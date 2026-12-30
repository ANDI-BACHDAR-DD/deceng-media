import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const andi = { id: "00000000-0000-4000-8000-000000000001", email: "andi@example.com" };
const siti = { id: "00000000-0000-4000-8000-000000000002", email: "siti@example.com" };
const SPOKEN = JSON.stringify([{ start: 0, end: 2.4, text: "Baik, kita mulai." }, { start: 2.4, end: 6, text: "Hari ini tentang energi." }]);

let db: PGlite;

/** Runs a statement the way the Data API does: with the role and the token of whoever asks. */
async function as<T = Record<string, unknown>>(who: { id: string; email: string } | null, sql: string, params: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(who ? { sub: who.id, email: who.email } : {})]);
    await tx.exec(`set local role ${who ? "authenticated" : "anon"}`);
    return (await tx.query<T>(sql, params)).rows;
  });
}

beforeAll(async () => {
  db = new PGlite();
  // The parts of a Supabase project that the migrations rely on, open default grants on public included.
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth; grant usage on schema auth, public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    create table auth.users (id uuid primary key, email text);
    create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
    insert into auth.users values ('${andi.id}', '${andi.email}'), ('${siti.id}', '${siti.email}');
  `);
  const folder = new URL("../supabase/migrations/", import.meta.url);
  for (const file of readdirSync(folder).sort()) await db.exec(readFileSync(new URL(file, folder), "utf8"));
  for (const person of [andi, siti]) await as(person, "insert into deceng_media_profiles (id, email) values ($1, $2)", [person.id, person.email]);
});

describe("profiles", () => {
  it("can be made twice without harm, as the app does on every sign-in", async () => {
    await as(andi, "insert into deceng_media_profiles (id, email) values ($1, $2) on conflict (id) do nothing", [andi.id, andi.email]);
    expect(await as(andi, "select email from deceng_media_profiles")).toEqual([{ email: andi.email }]);
  });
  it("cannot be made for somebody else, or under another address", async () => {
    await expect(as(andi, "insert into deceng_media_profiles (id, email) values (gen_random_uuid(), $1)", [andi.email])).rejects.toThrow(/row-level security/);
    await expect(as({ id: andi.id, email: "x@example.com" }, "insert into deceng_media_profiles (id, email) values ($1, $2)", [andi.id, siti.email])).rejects.toThrow(/row-level security/);
  });
  it("let people change their name, not their address", async () => {
    await as(andi, "update deceng_media_profiles set full_name = 'Andi'");
    expect(await as(siti, "select full_name from deceng_media_profiles")).toEqual([{ full_name: null }]);
    await expect(as(andi, "update deceng_media_profiles set email = 'x'")).rejects.toThrow(/permission denied/);
  });
});

describe("transcripts", () => {
  const insert = "insert into deceng_media_transcripts (title, segments) values ($1, $2)";
  it("are private to their owner", async () => {
    await as(andi, insert, ["Kuliah fisika", SPOKEN]);
    expect(await as(andi, "select user_id, language, jsonb_array_length(segments) as parts from deceng_media_transcripts")).toEqual([{ user_id: andi.id, language: "auto", parts: 2 }]);
    expect(await as(siti, "select * from deceng_media_transcripts")).toEqual([]);
    expect(await as(siti, "delete from deceng_media_transcripts returning id")).toEqual([]);
    expect(await as(siti, "update deceng_media_transcripts set title = 'x' returning id")).toEqual([]);
    expect(await as(andi, "select title from deceng_media_transcripts")).toEqual([{ title: "Kuliah fisika" }]);
  });
  it("cannot be filed under another owner", async () => {
    await expect(as(siti, "insert into deceng_media_transcripts (user_id, title, segments) values ($1, 'x', '[]')", [andi.id])).rejects.toThrow(/permission denied/);
  });
  it.each([
    ["an object", '{"audio":"data"}'],
    ["a part with something else in it", '[{"start":0,"end":1,"text":"a","audio":"UklGRg=="}]'],
    ["a part without a moment", '[{"text":"a"}]'],
    ["a part that is no object", '["a"]'],
    ["a moment written as text", '[{"start":"0","end":1,"text":"a"}]'],
    ["a sound file written as text", JSON.stringify([{ start: 0, end: 1, text: "A".repeat(2001) }])],
  ])("hold words and moments only, not %s", async (_, segments) => {
    await expect(as(andi, insert, ["x", segments])).rejects.toThrow(/check constraint/);
  });
  it("remember when they were changed", async () => {
    await as(andi, "update deceng_media_transcripts set summary = 'Energi.'");
    expect(await as(andi, "select updated_at > created_at as later from deceng_media_transcripts")).toEqual([{ later: true }]);
  });
});

describe("activity", () => {
  it("has no column that could name or hold a file", async () => {
    const { rows } = await db.query<{ column_name: string }>("select column_name from information_schema.columns where table_schema = 'deceng_media' and table_name = 'media_activity_logs' order by ordinal_position");
    expect(rows.map((row) => row.column_name)).toEqual(["id", "user_id", "tool_name", "file_count", "original_bytes", "output_bytes", "created_at"]);
    await expect(as(andi, "insert into deceng_media_logs (tool_name, original_bytes, output_bytes) values ('kuliah.mp4', 1, 1)")).rejects.toThrow(/check constraint|permission denied/);
  });
  it("adds up to the totals of one person", async () => {
    await as(andi, "insert into deceng_media_logs (tool_name, file_count, original_bytes, output_bytes) values ('COMPRESS_VIDEO', 1, 1000, 200), ('IMAGE_BATCH', 3, 100, 150), ('TRANSCRIBE', 1, 5000, 10)");
    expect(await as(andi, "select transcripts::int, files::int, saved_bytes::int, local_bytes::int from deceng_media_totals")).toEqual([{ transcripts: 1, files: 5, saved_bytes: 800, local_bytes: 6100 }]);
    expect(await as(siti, "select files::int, local_bytes::int from deceng_media_totals")).toEqual([{ files: 0, local_bytes: 0 }]);
  });
  it("cannot be rewritten", async () => {
    await expect(as(andi, "update deceng_media_logs set output_bytes = 0")).rejects.toThrow(/permission denied|cannot update/);
  });
});

describe("guests", () => {
  it.each(["profiles", "transcripts", "logs", "totals"])("cannot read %s", async (view) => {
    await expect(as(null, `select * from deceng_media_${view}`)).rejects.toThrow(/permission denied/);
  });
});
