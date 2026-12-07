import { createClient } from "npm:@supabase/supabase-js@2";

// Runs every 15 minutes (pg_cron). Permanently deletes expired story and snap FILES from storage,
// then removes expired story rows. Snap rows are kept (path emptied) so daily streaks keep working.
Deno.serve(async () => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const iso = (ms: number) => new Date(Date.now() - ms).toISOString();
  const { data: stories } = await sb.from("stories").select("id,path").lt("expires_at", new Date().toISOString()).limit(500);
  const { data: snaps } = await sb.from("snaps").select("id,path").neq("path", "")
    .or(`created_at.lt.${iso(24 * 3600e3)},viewed_at.lt.${iso(10 * 60e3)}`).limit(500);
  const paths = [...(stories ?? []).map((x) => x.path), ...(snaps ?? []).map((x) => x.path)].filter(Boolean);
  let removed = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const { data, error } = await sb.storage.from("media").remove(paths.slice(i, i + 100));
    if (error) return Response.json({ error: error.message }, { status: 500 });
    removed += data?.length ?? 0;
  }
  if (stories?.length) await sb.from("stories").delete().in("id", stories.map((x) => x.id));
  if (snaps?.length) await sb.from("snaps").update({ path: "" }).in("id", snaps.map((x) => x.id));
  return Response.json({ stories: stories?.length ?? 0, snaps: snaps?.length ?? 0, filesRemoved: removed });
});
