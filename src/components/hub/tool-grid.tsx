"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { toolBySlug, type ToolGroup, type ToolSlug } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { Vignette } from "./vignettes";

/** The two that people come for lead. */
const PLACES: readonly { slug: ToolSlug; span: string }[] = [
  { slug: "compress-video", span: "md:col-span-3 xl:col-span-5" },
  { slug: "transcribe", span: "md:col-span-3 xl:col-span-7" },
  { slug: "trim-merge", span: "md:col-span-2 xl:col-span-4" },
  { slug: "audio-studio", span: "md:col-span-2 xl:col-span-4" },
  { slug: "recorder", span: "md:col-span-2 xl:col-span-4" },
  { slug: "background-remover", span: "md:col-span-3 xl:col-span-7" },
  { slug: "image-batch", span: "md:col-span-3 xl:col-span-5" },
];
const EDGE: Record<ToolGroup, string> = { Video: "hoverable:hover:border-violet/60", Sound: "hoverable:hover:border-cyan/60", Photo: "hoverable:hover:border-rose/60" };

export function ToolGrid() {
  return (
    <ul className="grid gap-4 md:grid-cols-6 xl:grid-cols-12">
      {PLACES.map(({ slug, span }) => {
        const tool = toolBySlug(slug);
        if (!tool) return null;
        return (
          <motion.li key={slug} initial="rest" whileHover="active" whileFocus="active" className={span}>
            <Link href={`/tools/${slug}`} className={cn("glass flex h-full flex-col overflow-hidden rounded-2xl transition-[border-color]", EDGE[tool.group])}>
              <div className="h-[218px] pt-3"><Vignette slug={slug} /></div>
              <div className="mt-auto p-6 pt-4">
                <h3 className="flex items-baseline justify-between gap-3 text-lg font-bold tracking-[-0.025em]">{tool.name}{tool.ready ? null : <span className="text-xs font-medium tracking-normal text-faint">Soon</span>}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{tool.summary}</p>
              </div>
            </Link>
          </motion.li>
        );
      })}
    </ul>
  );
}
