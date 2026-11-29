/** Capability detection, reported with every benchmark run and used later to pick a tier. */

export interface GpuInfo {
  available: boolean;
  error?: string;
  vendor?: string;
  architecture?: string;
  device?: string;
  description?: string;
  isFallbackAdapter?: boolean;
  features?: string[];
  limits?: Record<string, number>;
}

export interface EnvInfo {
  userAgent: string;
  platform?: string;
  isIOS: boolean;
  isAndroid: boolean;
  hardwareConcurrency?: number;
  deviceMemoryGB?: number;
  crossOriginIsolated: boolean;
  sharedArrayBuffer: boolean;
  wasmSimd: boolean;
  gpu: GpuInfo;
  storage?: { quotaMB?: number; usageMB?: number; persisted?: boolean };
  screen: string;
}

const GPU_LIMITS = [
  'maxBufferSize',
  'maxStorageBufferBindingSize',
  'maxComputeWorkgroupStorageSize',
  'maxComputeInvocationsPerWorkgroup',
  'maxComputeWorkgroupSizeX',
  'maxStorageBuffersPerShaderStage',
] as const;

export function detectPlatform(ua = navigator.userAgent): { isIOS: boolean; isAndroid: boolean } {
  const iPadOS = typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return { isIOS: /iPad|iPhone|iPod/.test(ua) || iPadOS, isAndroid: /Android/.test(ua) };
}

export async function getGpuInfo(): Promise<GpuInfo> {
  const gpu = (navigator as Navigator & { gpu?: GPU }).gpu;
  if (!gpu) return { available: false, error: 'navigator.gpu is undefined' };
  try {
    const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) return { available: false, error: 'requestAdapter() returned null' };
    const info = adapter.info;
    const limits: Record<string, number> = {};
    for (const key of GPU_LIMITS) limits[key] = Number(adapter.limits[key]);
    return {
      available: true,
      vendor: info?.vendor,
      architecture: info?.architecture,
      device: info?.device,
      description: info?.description,
      isFallbackAdapter: (info as GPUAdapterInfo & { isFallbackAdapter?: boolean })?.isFallbackAdapter,
      features: [...adapter.features].sort(),
      limits,
    };
  } catch (error) {
    return { available: false, error: String(error) };
  }
}

function wasmSimdSupported(): boolean {
  // Smallest module using a v128 instruction (from wasm-feature-detect).
  const bytes = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
  try {
    return WebAssembly.validate(bytes);
  } catch {
    return false;
  }
}

export async function getEnvInfo(): Promise<EnvInfo> {
  const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: { platform?: string } };
  let storage: EnvInfo['storage'];
  try {
    const estimate = await navigator.storage?.estimate?.();
    const persisted = await navigator.storage?.persisted?.();
    storage = {
      quotaMB: estimate?.quota !== undefined ? Math.round(estimate.quota / 2 ** 20) : undefined,
      usageMB: estimate?.usage !== undefined ? Math.round(estimate.usage / 2 ** 20) : undefined,
      persisted,
    };
  } catch {
    storage = undefined;
  }
  return {
    userAgent: navigator.userAgent,
    platform: nav.userAgentData?.platform ?? navigator.platform,
    ...detectPlatform(),
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemoryGB: nav.deviceMemory,
    crossOriginIsolated: self.crossOriginIsolated === true,
    sharedArrayBuffer: typeof SharedArrayBuffer !== 'undefined',
    wasmSimd: wasmSimdSupported(),
    gpu: await getGpuInfo(),
    storage,
    screen: `${screen.width}×${screen.height} @${devicePixelRatio}x`,
  };
}
