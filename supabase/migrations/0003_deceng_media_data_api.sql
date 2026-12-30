-- The Data API of Supabase serves the public schema. These views are the door to the tables above. They run with the rights of
-- whoever asks (security_invoker), so the policies and column grants of the tables decide, and no project setting has to change.

create view public.deceng_media_profiles with (security_invoker = true) as
  select id, email, full_name, created_at from deceng_media.profiles;
create view public.deceng_media_transcripts with (security_invoker = true) as
  select id, user_id, title, language, duration_seconds, segments, summary, created_at, updated_at from deceng_media.saved_transcripts;
create view public.deceng_media_logs with (security_invoker = true) as
  select id, user_id, tool_name, file_count, original_bytes, output_bytes, created_at from deceng_media.media_activity_logs;

-- Lifetime totals for the account page. A result that grew counts as nothing saved, not as a loss.
create view public.deceng_media_totals with (security_invoker = true) as
  select
    (select count(*) from deceng_media.saved_transcripts) as transcripts,
    coalesce(sum(file_count), 0)::bigint as files,
    coalesce(sum(greatest(original_bytes - output_bytes, 0)) filter (where tool_name in ('COMPRESS_VIDEO', 'IMAGE_BATCH')), 0)::bigint as saved_bytes,
    -- What an online converter would have made this person upload.
    coalesce(sum(original_bytes), 0)::bigint as local_bytes
  from deceng_media.media_activity_logs;

revoke all on public.deceng_media_profiles, public.deceng_media_transcripts, public.deceng_media_logs, public.deceng_media_totals
  from public, anon, authenticated;

grant select, insert (id, email, full_name), update (full_name) on public.deceng_media_profiles to authenticated;
grant select, insert (title, language, duration_seconds, segments, summary), update (title, segments, summary), delete
  on public.deceng_media_transcripts to authenticated;
grant select, insert (tool_name, file_count, original_bytes, output_bytes), delete on public.deceng_media_logs to authenticated;
grant select on public.deceng_media_totals to authenticated;
