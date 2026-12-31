"use client";

import { Captions } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Twice } from "@/components/ui/twice";
import type { SavedTranscript } from "@/lib/database.types";
import { clock } from "@/lib/media/time";
import { cloud } from "@/lib/supabase";
import { useAccount } from "@/stores/account";

type Entry = Pick<SavedTranscript, "id" | "title" | "language" | "duration_seconds" | "created_at">;

/** The transcripts somebody chose to keep. Without their words, which are loaded when one is opened. */
export function SavedList() {
  const refresh = useAccount((state) => state.refresh);
  const [list, setList] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const { data, error } = await (await cloud()).from("deceng_media_transcripts").select("id, title, language, duration_seconds, created_at").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      setList(data);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);
  async function remove(id: string) {
    const { error } = await (await cloud()).from("deceng_media_transcripts").delete().eq("id", id);
    if (error) return setFailed(true);
    setList((old) => old?.filter((entry) => entry.id !== id) ?? null);
    void refresh();
  }
  return (
    <section aria-label="Saved transcripts" className="mt-10 max-w-[680px]">
      <h2 className="text-xl font-bold tracking-[-0.03em]">Saved transcripts</h2>
      {failed ? <p role="alert" className="mt-3 text-sm text-rose-ink">Your transcripts couldn&apos;t be reached. <button type="button" onClick={() => void load()} className="font-semibold underline underline-offset-4">Try again</button></p> : null}
      {list?.length === 0 ? <p className="mt-3 text-[15px] leading-relaxed text-muted">None yet. <Link href="/tools/transcribe" className="font-semibold text-violet-ink underline-offset-4 hover:underline">Write down a recording</Link>, and choose “Keep in my account”.</p> : null}
      <ul className="mt-4 space-y-2">
        {list?.map(({ id, title, language, duration_seconds: seconds, created_at: created }) => (
          <li key={id} className="glass flex items-center gap-3 rounded-xl p-2.5 pl-4">
            <Captions className="size-5 shrink-0 text-violet-ink" strokeWidth={1.75} aria-hidden="true" />
            <Link href={`/tools/transcribe?saved=${id}`} className="min-w-0 flex-1 rounded-md"><span className="block truncate font-semibold">{title}</span><span className="block truncate text-[13px] text-muted">{new Date(created).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}, {clock(seconds)}{language === "auto" ? "" : `, ${language === "id" ? "Indonesian" : "English"}`}</span></Link>
            <Button size="sm" asChild className="max-sm:hidden"><Link href={`/tools/transcribe?saved=${id}`}>Open</Link></Button>
            <Twice size="sm" variant="ghost" ask="Delete it?" aria-label={`Delete ${title}`} onConfirm={() => void remove(id)}>Delete</Twice>
          </li>
        ))}
      </ul>
    </section>
  );
}
