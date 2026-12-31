import { z } from "zod";

/** What comes back from the model, and what is kept with a transcript. */
export const SummaryShape = z.object({
  overview: z.string().describe("Two to four sentences: what this was about and what came out of it."),
  points: z.array(z.string()).describe("The most important points in the order they came up. Three to ten, each one full sentence."),
  tasks: z.array(z.object({ task: z.string(), who: z.string().nullable().describe("Only if it was said."), when: z.string().nullable().describe("Only if it was said, in the words used.") })).describe("Things somebody has to do. Empty if none were mentioned."),
});
export type Summary = z.infer<typeof SummaryShape>;

/** A day of lectures. More than this is no transcript. */
export const MOST_LETTERS = 400_000;
export const Question = z.object({ text: z.string().trim().min(40).max(MOST_LETTERS), language: z.enum(["id", "en"]) }).strict();

const FILE = /data:(application|video|audio|image)[^"',]*;base64,|[A-Za-z0-9+/=]{2000,}/i;
/** A transcript is words. A long run without a space is a file in disguise. */
export const looksLikeFile = (text: string) => FILE.test(text);

const HEADS = { id: ["Ringkasan", "Poin penting", "Tugas"], en: ["Summary", "Key points", "Tasks"] } as const;

/** As plain text, for the clipboard and for the account. It can be read back. */
export function writeSummary(summary: Summary, language: "id" | "en"): string {
  const [overview, points, tasks] = HEADS[language];
  const task = ({ task: what, who, when }: Summary["tasks"][number]) => `- ${what}${who || when ? ` (${[who, when].filter(Boolean).join(", ")})` : ""}`;
  return [`${overview}\n${summary.overview}`, summary.points.length > 0 ? `${points}\n${summary.points.map((point) => `- ${point}`).join("\n")}` : "", summary.tasks.length > 0 ? `${tasks}\n${summary.tasks.map(task).join("\n")}` : ""].filter(Boolean).join("\n\n");
}
