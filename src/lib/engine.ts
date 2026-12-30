/** What this browser brings for the heavy work of the coming tools. Measured, not guessed from its name. */
export interface Engine {
  /** Shared memory between threads, which the COOP and COEP headers of this site switch on. */
  threads: number;
  simd: boolean;
  gpu: boolean;
  recorder: boolean;
}

/** The smallest module with one SIMD instruction in it. Browsers without SIMD refuse it. */
const SIMD = Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11);

type WithGpu = Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } };

export async function measureEngine(): Promise<Engine> {
  const { gpu } = navigator as WithGpu;
  const shared = typeof SharedArrayBuffer !== "undefined" && window.crossOriginIsolated;
  return {
    threads: shared ? Math.max(1, navigator.hardwareConcurrency || 1) : 1,
    simd: typeof WebAssembly === "object" && WebAssembly.validate(SIMD),
    gpu: gpu ? (await gpu.requestAdapter().catch(() => null)) !== null : false,
    recorder: typeof MediaRecorder !== "undefined" && typeof navigator.mediaDevices?.getDisplayMedia === "function",
  };
}
