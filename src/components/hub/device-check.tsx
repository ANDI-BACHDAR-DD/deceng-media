"use client";

import { useEffect, useState } from "react";
import { measureEngine, type Engine } from "@/lib/engine";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";

/** What the coming engines will find here. Every value is measured in this browser when the page opens. */
export function DeviceCheck() {
  const [engine, setEngine] = useState<Engine | null>(null);
  useEffect(() => void measureEngine().then(setEngine), []);
  const rows: [string, string, boolean][] = engine
    ? [
        ["Video work", engine.threads > 1 ? plural(engine.threads, "thread") : "1 thread", engine.threads > 1],
        ["Fast arithmetic", engine.simd ? "SIMD ready" : "Not available", engine.simd],
        ["Graphics chip for AI", engine.gpu ? "WebGPU ready" : "Processor instead", engine.gpu],
        ["Screen recording", engine.recorder ? "Ready" : "Not on this device", engine.recorder],
      ]
    : [];
  return (
    <section aria-labelledby="device" className="mt-14 grid gap-x-12 gap-y-6 border-t pt-8 md:mt-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.9fr)]">
      <div>
        <h2 id="device" className="text-xl font-bold tracking-[-0.03em]">Your device does the work</h2>
        <p className="mt-2 max-w-[42ch] text-sm leading-relaxed text-muted">This is what the studio found in this browser. Nothing about it is sent anywhere.</p>
      </div>
      <dl className="grid min-h-[60px] grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
        {rows.map(([label, value, good]) => (
          <div key={label}><dt className="text-[13px] text-muted">{label}</dt><dd className="mt-1.5 flex items-center gap-2 text-sm font-semibold"><span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", good ? "bg-emerald" : "bg-faint")} />{value}</dd></div>
        ))}
      </dl>
    </section>
  );
}
