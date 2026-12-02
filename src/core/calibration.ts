/**
 * The conflict classifier in use, kept in memory. It is trained from the stored decisions at app
 * start and after each Apply on the check screen; training takes milliseconds. `train` returns the
 * hand-set prior until there are 30 labelled decisions with both labels (src/check/calibrate.ts).
 */

import { PRIOR, samplesFromResolutions, train, type CalibrationModel } from '../check/calibrate';
import { allResolutions } from './corrections';

export interface CalibrationState {
  model: CalibrationModel;
  /** Labelled decisions stored ('ignored' ones carry no label). */
  labelled: number;
  /** All stored decisions. */
  records: number;
}

let state: CalibrationState = { model: PRIOR, labelled: 0, records: 0 };
const listeners = new Set<() => void>();

export const calibration = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getSnapshot: (): CalibrationState => state,
};

/** Re-trains from every stored decision. Never throws: on a storage error the model stays as it is. */
export async function retrainCalibration(now = Date.now()): Promise<CalibrationState> {
  try {
    const records = await allResolutions();
    const samples = samplesFromResolutions(records);
    state = { model: train(samples, { trainedAt: now }), labelled: samples.length, records: records.length };
  } catch (error) {
    console.warn('Could not train the lyrics-check model:', error);
  }
  for (const l of listeners) l();
  return state;
}
