-- Every row belongs to one person, and only that person can see or change it. Guests have no access at all.

create policy own_select on deceng_media.profiles for select to authenticated using (id = (select auth.uid()));
-- The address has to be the one in the token, so nobody can file a profile under the address of somebody else.
create policy own_insert on deceng_media.profiles for insert to authenticated
  with check (id = (select auth.uid()) and email is not distinct from ((select auth.jwt()) ->> 'email'));
create policy own_update on deceng_media.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy own_select on deceng_media.saved_transcripts for select to authenticated using (user_id = (select auth.uid()));
create policy own_insert on deceng_media.saved_transcripts for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_update on deceng_media.saved_transcripts for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_remove on deceng_media.saved_transcripts for delete to authenticated using (user_id = (select auth.uid()));

-- A log is a record: it can be added, read and removed, not rewritten.
create policy own_select on deceng_media.media_activity_logs for select to authenticated using (user_id = (select auth.uid()));
create policy own_insert on deceng_media.media_activity_logs for insert to authenticated with check (user_id = (select auth.uid()));
create policy own_remove on deceng_media.media_activity_logs for delete to authenticated using (user_id = (select auth.uid()));

grant usage on schema deceng_media to authenticated;
revoke all on function deceng_media.valid_segments(jsonb), deceng_media.touch() from public, anon;
grant execute on function deceng_media.valid_segments(jsonb) to authenticated;
grant select, insert (id, email, full_name), update (full_name) on deceng_media.profiles to authenticated;
grant select, insert (title, language, duration_seconds, segments, summary), update (title, segments, summary), delete
  on deceng_media.saved_transcripts to authenticated;
grant select, insert (tool_name, file_count, original_bytes, output_bytes), delete on deceng_media.media_activity_logs to authenticated;
