/// <reference lib="webworker" />
// Vocal separation with a browser export of HTDemucs v4 (see src/separation/demucs-dsp.ts).
import '../metrics/probe'; // must be first: instruments WebAssembly and WebGPU allocations
import { configureOrt, createSession, defaultThreads, ort, tensorData } from '../lib/ort';
import { modelById } from '../models';
import { BINS, FRAMES, SEGMENT, StemAccumulator, segmentSpectrogram } from '../separation/demucs-dsp';
import { downloadModel } from './download';
import { Probe, forwardConsole, handle, log, newStats, post, progress } from './kit';
import type { SeparateRequest, SeparateResult } from './protocol';

interface ChainManifest {
  pieces: Array<{ file: string; inputs: string[]; outputs: string[] }>;
  outputs: { freq: string; time: string };
}

forwardConsole();

handle(async (data) => {
  const request = data as SeparateRequest;
  const model = modelById(request.modelId);
  const threads = request.threads > 0 ? (self.crossOriginIsolated ? request.threads : 1) : defaultThreads();
  configureOrt(threads);
  const stats = newStats(request.backend, threads);
  const probe = new Probe();

  // Download.
  const files = await downloadModel(model, stats);

  // Load.
  const t0 = performance.now();
  progress('load', 0, 1);
  let runSegment: (mix: ort.Tensor, spec: ort.Tensor) => Promise<{ x: Float32Array; xt: Float32Array }>;
  const sessions: ort.InferenceSession[] = [];
  if (model.format === 'demucs-chain') {
    const manifest = JSON.parse(new TextDecoder().decode(files.get('htdemucs_split_manifest.json'))) as ChainManifest;
    for (const [i, piece] of manifest.pieces.entries()) {
      const bytes = files.get(piece.file);
      if (!bytes) throw new Error(`Missing chain piece ${piece.file}`);
      sessions.push(
        await createSession(bytes, request.backend, {
          forceCpuNodeNames: i === 0 ? model.forceCpuNodeNames : undefined,
          gpuOutputs: true,
          optLevel: request.optLevel,
        }),
      );
      files.delete(piece.file); // let the download buffer be collected
      progress('load', i + 1, manifest.pieces.length);
    }
    // Last piece that reads each intermediate tensor, so it can be disposed right after.
    const lastUse = new Map<string, number>();
    manifest.pieces.forEach((piece, i) => piece.inputs.forEach((name) => lastUse.set(name, i)));
    runSegment = async (mix, spec) => {
      const live = new Map<string, ort.Tensor>([
        ['mix', mix],
        ['mag', spec],
      ]);
      for (const [i, piece] of manifest.pieces.entries()) {
        const feeds: Record<string, ort.Tensor> = {};
        for (const name of piece.inputs) {
          const tensor = live.get(name);
          if (!tensor) throw new Error(`Chain tensor ${name} missing before ${piece.file}`);
          feeds[name] = tensor;
        }
        const out = await sessions[i].run(feeds);
        for (const name of piece.outputs) live.set(name, out[name]);
        for (const name of piece.inputs) {
          if (lastUse.get(name) === i && name !== 'mix' && name !== 'mag') {
            live.get(name)?.dispose();
            live.delete(name);
          }
        }
      }
      const xTensor = live.get(manifest.outputs.freq)!;
      const xtTensor = live.get(manifest.outputs.time)!;
      const result = { x: (await tensorData(xTensor)).slice(), xt: (await tensorData(xtTensor)).slice() };
      for (const [name, tensor] of live) if (name !== 'mix' && name !== 'mag') tensor.dispose();
      return result;
    };
  } else {
    const bytes = files.values().next().value as Uint8Array;
    const session = await createSession(bytes, request.backend, { optLevel: request.optLevel });
    files.clear();
    progress('load', 1, 1);
    sessions.push(session);
    const mixName = session.inputNames.includes('mix') ? 'mix' : session.inputNames[0];
    const specName = session.inputNames.find((n) => n !== mixName)!;
    log(`inputs: ${session.inputNames.join(', ')}; outputs: ${session.outputNames.join(', ')}`);
    runSegment = async (mix, spec) => {
      const out = await session.run({ [mixName]: mix, [specName]: spec });
      let x: Float32Array | undefined;
      let xt: Float32Array | undefined;
      for (const name of session.outputNames) {
        const t = out[name];
        if (t.dims.length === 5) x = await tensorData(t);
        else if (t.dims.length === 4) xt = await tensorData(t);
      }
      if (!x || !xt) throw new Error('Unexpected Demucs outputs: ' + session.outputNames.join(', '));
      return { x, xt };
    };
  }
  stats.loadMs = performance.now() - t0;
  probe.sample();

  // Run.
  const total = request.left.length;
  const acc = new StemAccumulator(total);
  const starts = acc.segmentStarts;
  let firstSegmentMs = 0;
  for (const [s, start] of starts.entries()) {
    // Reported before the work, so a crash report names the segment that was running.
    progress('run', s, starts.length, `segment ${s + 1}/${starts.length}`);
    const h0 = performance.now();
    const left = StemAccumulator.slice(request.left, start);
    const right = StemAccumulator.slice(request.right, start);
    const mixData = new Float32Array(2 * SEGMENT);
    mixData.set(left, 0);
    mixData.set(right, SEGMENT);
    const spec = segmentSpectrogram(left, right);
    const mix = new ort.Tensor('float32', mixData, [1, 2, SEGMENT]);
    const specTensor = new ort.Tensor('float32', spec, [1, 4, BINS, FRAMES]);
    const r0 = performance.now();
    stats.hostMs += r0 - h0;
    const { x, xt } = await runSegment(mix, specTensor);
    const r1 = performance.now();
    stats.runMs += r1 - r0;
    if (s === 0) firstSegmentMs = r1 - r0;
    if (!Number.isFinite(x[0]) || !Number.isFinite(xt[0])) throw new Error(`Model produced NaN/Inf on segment ${s}`);
    acc.add(s, x, xt);
    stats.hostMs += performance.now() - r1;
    probe.sample();
  }
  progress('run', starts.length, starts.length, 'finishing');
  const f0 = performance.now();
  acc.finish();
  stats.hostMs += performance.now() - f0;

  for (const session of sessions) await session.release();
  probe.stop();
  stats.peak = probe.peak;
  stats.extra.segments = starts.length;
  stats.extra.firstSegmentMs = Math.round(firstSegmentMs);
  stats.extra.sessions = sessions.length;

  const result: SeparateResult = { vocals: acc.vocals, instrumental: acc.instrumental, segments: starts.length };
  post({ type: 'done', result, stats }, [acc.vocals[0].buffer, acc.vocals[1].buffer, acc.instrumental[0].buffer, acc.instrumental[1].buffer]);
});
