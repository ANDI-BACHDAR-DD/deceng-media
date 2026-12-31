"use client";

import { FileVideo2 } from "lucide-react";
import type { ReactNode } from "react";

/** For MKV, AVI and HEVC, which most browsers can't show. The engine can read them all the same. */
export function Unseen({ children }: { children?: ReactNode }) {
  return (
    <div className="screen grid aspect-video place-items-center rounded-2xl bg-black px-6 text-center text-white shadow-[0_0_0_1px_rgb(255_255_255/0.14)]">
      <div>
        <FileVideo2 className="mx-auto size-10 text-white/60" strokeWidth={1.5} aria-hidden="true" />
        <p className="mt-3 font-semibold">This browser can&apos;t show this format</p>
        <p className="mt-1 text-sm text-white/65">The video engine can still work with it.</p>
        {children}
      </div>
    </div>
  );
}
