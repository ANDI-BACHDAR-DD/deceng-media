-- Deceng Media: account data only. No table has a column that could hold a video, a recording or a photo, and the checks below
-- keep it that way. Everything sits in its own schema, so the app shares a Supabase project, and with it the accounts, with Deceng PDF.

create schema if not exists deceng_media;

create table deceng_media.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text check (char_length(email) <= 320),
  full_name text check (char_length(full_name) <= 120),
  created_at timestamptz not null default now()
);

-- A transcript is a list of {"start": 1.2, "end": 4.8, "text": "..."}: words and moments, nothing else.
create function deceng_media.valid_segments(segments jsonb) returns boolean
  language sql immutable parallel safe set search_path = ''
  as $$
    select pg_catalog.jsonb_typeof(segments) = 'array'
      and not exists (
        select 1 from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(segments) = 'array' then segments else '[]'::jsonb end) as part
        where pg_catalog.jsonb_typeof(part) <> 'object'
          or part - array['start', 'end', 'text'] <> '{}'::jsonb
          or pg_catalog.jsonb_typeof(part -> 'start') is distinct from 'number'
          or pg_catalog.jsonb_typeof(part -> 'end') is distinct from 'number'
          or pg_catalog.jsonb_typeof(part -> 'text') is distinct from 'string'
          or pg_catalog.char_length(part ->> 'text') > 2000
      )
  $$;

create table deceng_media.saved_transcripts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references deceng_media.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  language text not null default 'auto' check (language in ('id', 'en', 'auto')),
  duration_seconds double precision not null default 0 check (duration_seconds >= 0 and duration_seconds <= 172800),
  -- About ten hours of speech.
  segments jsonb not null check (octet_length(segments::text) <= 1048576 and deceng_media.valid_segments(segments)),
  summary text check (char_length(summary) <= 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index saved_transcripts_user_idx on deceng_media.saved_transcripts (user_id, created_at desc);

create function deceng_media.touch() returns trigger
  language plpgsql set search_path = ''
  as $$ begin new.updated_at := pg_catalog.now(); return new; end $$;
create trigger touch before update on deceng_media.saved_transcripts for each row execute function deceng_media.touch();

-- What a tool did, in numbers. There is no column for a file name, on purpose.
create table deceng_media.media_activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references deceng_media.profiles (id) on delete cascade,
  tool_name text not null check (tool_name in (
    'COMPRESS_VIDEO', 'TRIM_MERGE', 'AUDIO_STUDIO', 'TRANSCRIBE', 'RECORDER', 'BACKGROUND_REMOVER', 'IMAGE_BATCH'
  )),
  file_count integer not null default 1 check (file_count between 1 and 10000),
  original_bytes bigint not null check (original_bytes >= 0),
  output_bytes bigint not null check (output_bytes >= 0),
  created_at timestamptz not null default now()
);
create index media_activity_logs_user_idx on deceng_media.media_activity_logs (user_id, created_at desc);

-- Locked from the first moment. The policies that open the tables to their owners follow in the next migration.
alter table deceng_media.profiles enable row level security;
alter table deceng_media.saved_transcripts enable row level security;
alter table deceng_media.media_activity_logs enable row level security;
