import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { answer } from "@/lib/summary/answer";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const key = () => process.env.GEMINI_API_KEY?.trim() ?? "";

/** Whether the owner of the site has switched summaries on. */
export const GET = () => Response.json({ ready: key() !== "" }, { headers: { "cache-control": "no-store" } });

export const POST = (request: Request) => answer(request, key() ? createGoogleGenerativeAI({ apiKey: key() })(MODEL) : null);
