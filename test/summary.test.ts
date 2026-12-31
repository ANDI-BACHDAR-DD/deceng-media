import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { answer } from "@/lib/summary/answer";
import { limiter } from "@/lib/summary/limit";
import { SummaryShape, writeSummary } from "@/lib/summary/shape";

const good = { overview: "Kuliah tentang energi kinetik.", points: ["Energi naik empat kali lipat."], tasks: [{ task: "Kerjakan soal 1 sampai 5", who: null, when: "Jumat" }] };
const TEXT = "Hari ini kita akan membahas energi kinetik dan energi potensial. Kerjakan soal satu sampai lima.";

function model(text: string, seen: string[] = []) {
  return new MockLanguageModelV4({
    doGenerate: async (options) => {
      seen.push(JSON.stringify(options.prompt));
      return { content: [{ type: "text", text }], finishReason: { unified: "stop", raw: "stop" }, usage: { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } }, warnings: [] };
    },
  });
}
const ask = (body: unknown, headers: Record<string, string> = {}) => new Request("https://studio.test/api/summary", { method: "POST", headers: { host: "studio.test", "content-type": "application/json", "sec-fetch-site": "same-origin", origin: "https://studio.test", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
const always = () => true;

describe("a summary", () => {
  it("comes back in its shape, and the model gets the words and the language", async () => {
    const seen: string[] = [];
    const response = await answer(ask({ text: TEXT, language: "id" }), model(JSON.stringify(good), seen), always);
    expect(response.status).toBe(200);
    expect(SummaryShape.parse(await response.json())).toEqual(good);
    expect(seen[0]).toContain("energi potensial");
    expect(seen[0]).toContain("Indonesian");
  });
  it("is written down so that it can be read back", () => {
    expect(writeSummary(good, "id")).toBe("Ringkasan\nKuliah tentang energi kinetik.\n\nPoin penting\n- Energi naik empat kali lipat.\n\nTugas\n- Kerjakan soal 1 sampai 5 (Jumat)");
  });
  it.each([
    ["another site", { "sec-fetch-site": "cross-site" }, { text: TEXT, language: "id" }, 403],
    ["another origin", { origin: "https://evil.test" }, { text: TEXT, language: "id" }, 403],
    ["a form", { "content-type": "multipart/form-data; boundary=x" }, "x", 415],
    ["a file written out as text", {}, { text: `${TEXT} data:audio/mpeg;base64,AAAA`, language: "id" }, 415],
    ["a long run without a space", {}, { text: `${TEXT} ${"A".repeat(3000)}`, language: "id" }, 415],
    ["a few words", {}, { text: "halo", language: "id" }, 400],
    ["more than was asked for", {}, { text: TEXT, language: "id", file: "x" }, 400],
    ["broken JSON", {}, "{", 400],
  ])("refuses %s", async (_, headers, body, status) => {
    const seen: string[] = [];
    expect((await answer(ask(body, headers as Record<string, string>), model("{}", seen), always)).status).toBe(status);
    expect(seen).toEqual([]);
  });
  it("says so when it is switched off, asked too often, or broken", async () => {
    expect((await answer(ask({ text: TEXT, language: "id" }), null, always)).status).toBe(503);
    expect((await answer(ask({ text: TEXT, language: "id" }), model("{}"), () => false)).status).toBe(429);
    expect((await answer(ask({ text: TEXT, language: "id" }), model("not json"), always)).status).toBe(502);
  });
});

describe("the limit", () => {
  it("counts each visitor for an hour, and all of them for a day", () => {
    const allow = limiter(2, 1000, 5, 10_000);
    expect([allow("a", 0), allow("a", 1), allow("a", 2), allow("b", 3)]).toEqual([true, true, false, true]);
    expect(allow("a", 1500)).toBe(true);
    expect([allow("c", 1600), allow("d", 1700), allow("d", 12_000)]).toEqual([true, false, true]);
  });
});
