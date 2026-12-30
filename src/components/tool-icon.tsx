import { AudioLines, Captions, Images, MonitorUp, Scissors, Shrink, UserRoundCheck, type LucideIcon } from "lucide-react";
import type { ToolSlug } from "@/lib/tools";

const ICONS: Record<ToolSlug, LucideIcon> = {
  "compress-video": Shrink,
  "trim-merge": Scissors,
  recorder: MonitorUp,
  transcribe: Captions,
  "audio-studio": AudioLines,
  "background-remover": UserRoundCheck,
  "image-batch": Images,
};

export function ToolIcon({ slug, className }: { slug: ToolSlug; className?: string }) {
  const Icon = ICONS[slug];
  return <Icon className={className} strokeWidth={1.75} aria-hidden="true" />;
}
