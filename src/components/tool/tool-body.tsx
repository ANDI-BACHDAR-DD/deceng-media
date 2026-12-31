"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import type { ToolSlug } from "@/lib/tools";
import { ComingTool } from "./coming-tool";

const loading = () => <div className="mt-8 min-h-[440px]" role="status" aria-label="Opening the tool" />;

/** The engines need a browser: they are never part of what a server draws. */
const ENGINES: Partial<Record<ToolSlug, ComponentType>> = {
  "compress-video": dynamic(() => import("./compress/compress-tool"), { ssr: false, loading }),
  "trim-merge": dynamic(() => import("./trim/trim-tool"), { ssr: false, loading }),
  transcribe: dynamic(() => import("./transcribe/transcribe-tool"), { ssr: false, loading }),
  recorder: dynamic(() => import("./recorder/recorder-tool"), { ssr: false, loading }),
  "audio-studio": dynamic(() => import("./audio/audio-tool"), { ssr: false, loading }),
};

export function ToolBody({ slug }: { slug: ToolSlug }) {
  const Engine = ENGINES[slug];
  return Engine ? <Engine /> : <ComingTool slug={slug} />;
}
