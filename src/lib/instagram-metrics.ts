import { supabaseAdmin, supabaseConfigured } from "@/lib/supabase-admin";
import { graph, instagramAuth } from "@/lib/instagram";

// Coleta de métricas do @corte25_ (pedido do Andre, 17/12): base do agente analista de dias e horários.
// Roda a cada hora no servidor. Precisa da permissão instagram_manage_insights no token.

const METRICS: Record<string, string[]> = {
  REELS: ["reach", "views", "likes", "comments", "saved", "shares", "total_interactions"],
  FEED: ["reach", "views", "likes", "comments", "saved", "shares", "total_interactions", "follows", "profile_visits"],
  STORY: ["reach", "views", "replies", "shares", "total_interactions", "follows", "profile_visits"],
};
const COLS = ["reach", "views", "likes", "comments", "saved", "shares", "replies", "follows", "profile_visits", "total_interactions"];

type Media = { id: string; media_type?: string; media_product_type?: string; timestamp?: string; permalink?: string; caption?: string; like_count?: number; comments_count?: number };
type Insight = { name: string; values?: { value: number }[]; total_value?: { value: number } };

function read(list: Insight[]) {
  const out: Record<string, number> = {};
  for (const m of list) {
    const v = m.total_value?.value ?? m.values?.[0]?.value;
    if (typeof v === "number") out[m.name] = v;
  }
  return out;
}

// Pede as métricas juntas; se a Meta recusar alguma, pede uma por uma e pula as que não existem.
async function insights(id: string, names: string[], token: string) {
  try {
    const j = await graph(`${id}/insights`, { metric: names.join(","), access_token: token });
    return read((j.data as Insight[]) || []);
  } catch {
    const out: Record<string, number> = {};
    for (const n of names) {
      try {
        const j = await graph(`${id}/insights`, { metric: n, access_token: token });
        Object.assign(out, read((j.data as Insight[]) || []));
      } catch {}
    }
    return out;
  }
}

let busy = false;
export async function collectInstagramMetrics() {
  if (busy || !supabaseConfigured()) return { ok: false, reason: "ocupado ou sem Supabase" };
  busy = true;
  try {
    const { token, igId } = await instagramAuth();
    const fields = "id,media_type,media_product_type,timestamp,permalink,caption,like_count,comments_count";
    const [feed, stories, account] = await Promise.all([
      graph(`${igId}/media`, { fields, limit: "50", access_token: token }),
      graph(`${igId}/stories`, { fields: "id,media_type,media_product_type,timestamp,permalink", access_token: token }).catch(() => ({ data: [] })),
      graph(igId, { fields: "followers_count,media_count", access_token: token }).catch(() => ({}) as Record<string, unknown>),
    ]);
    // Posts das últimas 3 semanas ainda mudam; os mais antigos ficam como estão.
    const since = Date.now() - 21 * 86400_000;
    const list = [...((feed.data as Media[]) || []), ...((stories.data as Media[]) || [])].filter(
      (m) => !m.timestamp || new Date(m.timestamp).getTime() >= since,
    );
    let saved = 0;
    const errors: string[] = [];
    for (const m of list) {
      const product = m.media_product_type === "STORY" ? "STORY" : m.media_product_type === "REELS" ? "REELS" : "FEED";
      const ins = await insights(m.id, METRICS[product], token);
      if (!Object.keys(ins).length) errors.push(m.id);
      const row: Record<string, unknown> = {
        media_id: m.id,
        product,
        media_type: m.media_type ?? null,
        posted_at: m.timestamp ?? null,
        permalink: m.permalink ?? null,
        caption: m.caption ? m.caption.slice(0, 500) : null,
        raw: ins,
        updated_at: new Date().toISOString(),
      };
      for (const c of COLS) if (c in ins) row[c] = ins[c];
      if (row.likes == null && typeof m.like_count === "number") row.likes = m.like_count;
      if (row.comments == null && typeof m.comments_count === "number") row.comments = m.comments_count;
      const { error } = await supabaseAdmin().from("ig_metrics").upsert(row);
      if (!error) saved++;
    }
    if (typeof account.followers_count === "number") {
      const day = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10); // dia em Brasília
      await supabaseAdmin()
        .from("ig_account_daily")
        .upsert({ day, followers: account.followers_count, media_count: account.media_count ?? null, updated_at: new Date().toISOString() });
    }
    return { ok: true, posts: list.length, saved, sem_metricas: errors.length, seguidores: account.followers_count ?? null };
  } catch (e) {
    console.warn("[instagram-metricas]", (e as Error).message);
    return { ok: false, reason: (e as Error).message };
  } finally {
    busy = false;
  }
}
