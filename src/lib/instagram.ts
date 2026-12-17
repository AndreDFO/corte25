import { supabaseAdmin, supabaseConfigured } from "@/lib/supabase-admin";

// Publicação automática no Instagram @corte25_ pela API oficial da Meta (Graph API).
// Os arquivos ficam no Google Drive (pasta "Corte25 - Divulgação", compartilhada por link);
// a Meta baixa cada um por /api/midia/<id> (só ids que estão na fila).
//
// Variáveis no Railway:
//   META_APP_ID, META_APP_SECRET  → app da Meta do Andre (developers.facebook.com)
//   META_USER_TOKEN               → token de usuário do Explorador da Graph API (curto, vale 1 h)
//   META_PAGE_ID                  → opcional (padrão: página Corte25)
// Na 1ª vez o servidor troca o token curto por um token da página que não vence e guarda em app_secrets.

const GRAPH = "https://graph.facebook.com/v21.0";
export const PAGE_ID = (process.env.META_PAGE_ID || "1499673856568108").replace(/\D/g, "");
const SITE = (process.env.SITE_URL || "https://corte25.com.br").replace(/\/+$/, "");

type Post = {
  id: string;
  scheduled_at: string;
  kind: "reel" | "story" | "image";
  drive_id: string;
  caption: string | null;
  status: string;
  container_id: string | null;
  attempts: number;
};

export async function graph(path: string, params: Record<string, string>, method: "GET" | "POST" = "GET") {
  const qs = new URLSearchParams(params).toString();
  const r = await fetch(`${GRAPH}/${path}${method === "GET" ? `?${qs}` : ""}`, {
    method,
    ...(method === "POST" ? { body: new URLSearchParams(params), headers: { "Content-Type": "application/x-www-form-urlencoded" } } : {}),
  });
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown> & { error?: { message?: string } };
  if (!r.ok || j.error) throw new Error(j.error?.message || `Graph ${r.status}`);
  return j;
}

async function getSecret(key: string) {
  const { data } = await supabaseAdmin().from("app_secrets").select("value").eq("key", key).maybeSingle();
  return (data?.value as string | undefined) || null;
}
async function setSecret(key: string, value: string) {
  await supabaseAdmin().from("app_secrets").upsert({ key, value, updated_at: new Date().toISOString() });
}

// Token da página + id do Instagram ligado a ela. Troca o token curto na 1ª vez (ou quando o guardado falha).
// Se o META_USER_TOKEN do Railway mudou (ex.: token novo com mais permissões), troca de novo;
// se essa troca falhar (token curto já vencido), segue com o token guardado.
export async function instagramAuth(force = false): Promise<{ token: string; igId: string }> {
  const userToken = (process.env.META_USER_TOKEN || "").trim();
  const tag = userToken.slice(-12);
  const storedToken = await getSecret("ig_page_token");
  const storedIg = await getSecret("ig_user_id");
  const changed = Boolean(userToken) && (await getSecret("ig_user_token_tag")) !== tag;
  if (!force && !changed && storedToken && storedIg) return { token: storedToken, igId: storedIg };
  try {
    return await exchange(userToken, tag);
  } catch (e) {
    if (!force && storedToken && storedIg) {
      await setSecret("ig_user_token_tag", tag); // não tenta de novo a cada volta com o mesmo token vencido
      return { token: storedToken, igId: storedIg };
    }
    throw e;
  }
}

async function exchange(userToken: string, tag: string) {
  const appId = process.env.META_APP_ID || "";
  const secret = process.env.META_APP_SECRET || "";
  if (!appId || !secret || !userToken) throw new Error("Faltam META_APP_ID, META_APP_SECRET ou META_USER_TOKEN no Railway.");
  const long = await graph("oauth/access_token", {
    grant_type: "fb_exchange_token",
    client_id: appId,
    client_secret: secret,
    fb_exchange_token: userToken,
  });
  const page = await graph(PAGE_ID, { fields: "access_token,instagram_business_account", access_token: String(long.access_token) });
  const token = String(page.access_token || "");
  const igId = String((page.instagram_business_account as { id?: string } | undefined)?.id || "");
  if (!token) throw new Error("A Meta não devolveu o token da página Corte25 (o usuário administra a página?).");
  if (!igId) throw new Error("A página Corte25 não tem Instagram profissional ligado.");
  await setSecret("ig_page_token", token);
  await setSecret("ig_user_id", igId);
  await setSecret("ig_user_token_tag", tag);
  return { token, igId };
}

export const mediaUrl = (driveId: string) => `${SITE}/api/midia/${encodeURIComponent(driveId)}`;

async function save(id: string, fields: Record<string, unknown>) {
  await supabaseAdmin().from("social_posts").update({ ...fields, updated_at: new Date().toISOString() }).eq("id", id);
}

async function step(p: Post, auth: { token: string; igId: string }) {
  if (!p.container_id) {
    const url = mediaUrl(p.drive_id);
    const params: Record<string, string> = { access_token: auth.token };
    if (p.kind === "reel") Object.assign(params, { media_type: "REELS", video_url: url, share_to_feed: "true" });
    else if (p.kind === "story") Object.assign(params, { media_type: "STORIES", video_url: url });
    else Object.assign(params, { image_url: url });
    if (p.caption && p.kind !== "story") params.caption = p.caption;
    const c = await graph(`${auth.igId}/media`, params, "POST");
    await save(p.id, { container_id: String(c.id), status: "processando", attempts: p.attempts + 1, error: null });
    return;
  }
  const s = await graph(p.container_id, { fields: "status_code,status", access_token: auth.token });
  if (s.status_code === "ERROR" || s.status_code === "EXPIRED") {
    await save(p.id, { status: "erro", error: String(s.status || s.status_code).slice(0, 500) });
    return;
  }
  if (s.status_code !== "FINISHED") return; // ainda processando: tenta na próxima volta
  const pub = await graph(`${auth.igId}/media_publish`, { creation_id: p.container_id, access_token: auth.token }, "POST");
  const media = await graph(String(pub.id), { fields: "permalink", access_token: auth.token }).catch(() => ({}) as Record<string, unknown>);
  await save(p.id, { status: "publicado", media_id: String(pub.id), permalink: (media.permalink as string) || null });
}

let running = false;
export async function publishDue() {
  if (running || !supabaseConfigured()) return { ok: false, reason: "ocupado ou sem Supabase" };
  running = true;
  try {
    const { data, error } = await supabaseAdmin()
      .from("social_posts")
      .select("*")
      .in("status", ["agendado", "processando"])
      .lte("scheduled_at", new Date().toISOString())
      .order("scheduled_at")
      .limit(5);
    if (error) throw new Error(error.message);
    if (!data?.length) return { ok: true, done: 0 };
    let auth = await instagramAuth();
    for (const p of data as Post[]) {
      try {
        await step(p, auth);
      } catch (e) {
        const msg = (e as Error).message;
        // Token guardado parou de valer: troca de novo uma vez.
        if (/token|session|OAuth/i.test(msg)) {
          try {
            auth = await instagramAuth(true);
            await step(p, auth);
            continue;
          } catch {}
        }
        const fail = p.attempts + 1 >= 3;
        await save(p.id, { error: msg.slice(0, 500), attempts: p.attempts + 1, ...(fail ? { status: "erro" } : {}) });
      }
    }
    return { ok: true, done: data.length };
  } catch (e) {
    console.warn("[instagram]", (e as Error).message);
    return { ok: false, reason: (e as Error).message };
  } finally {
    running = false;
  }
}

export function startInstagramPublisher() {
  const t = setInterval(() => publishDue().catch(() => {}), 2 * 60_000);
  t.unref?.();
  // Métricas a cada hora (stories só têm dados por 24 h).
  const m = setInterval(() => {
    import("./instagram-metrics").then((x) => x.collectInstagramMetrics()).catch(() => {});
  }, 60 * 60_000);
  m.unref?.();
}
