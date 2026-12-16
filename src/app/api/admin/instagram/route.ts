import { connection } from "next/server";
import { isOwnerAdmin, keyMatches } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { instagramAuth, publishDue } from "@/lib/instagram";

// Fila do Instagram. Acesso: dono logado com ADMIN_KEY no navegador, ou cabeçalho x-admin-key.
async function guard(req: Request) {
  await connection();
  const key = req.headers.get("x-admin-key") || "";
  if (key && keyMatches(key)) return null;
  return (await isOwnerAdmin()) ? null : Response.json({ error: "Acesso negado." }, { status: 403 });
}

// GET: estado do token e os posts. ?rodar=1 publica os vencidos agora.
export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const url = new URL(req.url);
  const run = url.searchParams.get("rodar") ? await publishDue() : null;
  let conta: string;
  try {
    const a = await instagramAuth();
    conta = `ok (instagram ${a.igId})`;
  } catch (e) {
    conta = (e as Error).message;
  }
  const { data, error } = await supabaseAdmin()
    .from("social_posts")
    .select("id,scheduled_at,kind,drive_id,caption,status,permalink,error,attempts")
    .order("scheduled_at", { ascending: false })
    .limit(100);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ conta, rodou: run, posts: data });
}

// POST: { posts: [{ quando: ISO, tipo: "reel"|"story"|"image", drive_id, legenda? }] }
export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as { posts?: Record<string, unknown>[] };
  const rows = [];
  for (const p of b.posts || []) {
    const when = new Date(String(p.quando || ""));
    const kind = String(p.tipo || "");
    const drive = String(p.drive_id || "");
    if (isNaN(when.getTime())) return Response.json({ error: "Data inválida." }, { status: 400 });
    if (!["reel", "story", "image"].includes(kind)) return Response.json({ error: "Tipo inválido." }, { status: 400 });
    if (!/^[\w-]{10,100}$/.test(drive)) return Response.json({ error: "drive_id inválido." }, { status: 400 });
    rows.push({ scheduled_at: when.toISOString(), kind, drive_id: drive, caption: p.legenda ? String(p.legenda).slice(0, 2200) : null });
  }
  if (!rows.length) return Response.json({ error: "Nenhum post." }, { status: 400 });
  const { data, error } = await supabaseAdmin().from("social_posts").insert(rows).select("id,scheduled_at,kind");
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ criados: data });
}

// DELETE ?id=<uuid>: cancela um post que ainda não saiu.
export async function DELETE(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const id = new URL(req.url).searchParams.get("id") || "";
  const { error } = await supabaseAdmin().from("social_posts").update({ status: "cancelado" }).eq("id", id).eq("status", "agendado");
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}
