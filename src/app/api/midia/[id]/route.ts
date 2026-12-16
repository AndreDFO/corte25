import { connection } from "next/server";
import { supabaseAdmin, supabaseConfigured } from "@/lib/supabase-admin";

// Entrega à Meta o arquivo do Google Drive de um post da fila do Instagram.
// Só serve ids que estão na fila e ainda não saíram (não é um proxy aberto do Drive).
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await ctx.params;
  if (!supabaseConfigured() || !/^[\w-]{10,100}$/.test(id)) return new Response("Não encontrado", { status: 404 });
  const { data } = await supabaseAdmin()
    .from("social_posts")
    .select("id")
    .eq("drive_id", id)
    .in("status", ["agendado", "processando"])
    .limit(1);
  if (!data?.length) return new Response("Não encontrado", { status: 404 });
  const r = await fetch(`https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`, {
    redirect: "follow",
  });
  const type = r.headers.get("content-type") || "";
  if (!r.ok || !r.body || type.startsWith("text/html")) return new Response("Arquivo indisponível no Drive", { status: 502 });
  const headers = new Headers({ "Content-Type": type, "Cache-Control": "no-store" });
  const len = r.headers.get("content-length");
  if (len) headers.set("Content-Length", len);
  return new Response(r.body, { headers });
}
