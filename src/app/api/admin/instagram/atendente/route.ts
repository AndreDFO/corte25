import { connection } from "next/server";
import { isOwnerAdmin, keyMatches } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { runAtendente } from "@/lib/instagram-atendente";

// Atendente do Instagram. GET lista as últimas respostas; ?rodar=1 roda agora.
export async function GET(req: Request) {
  await connection();
  const key = req.headers.get("x-admin-key") || "";
  if (!(key && keyMatches(key)) && !(await isOwnerAdmin())) return Response.json({ error: "Acesso negado." }, { status: 403 });
  const run = new URL(req.url).searchParams.get("rodar") ? await runAtendente() : null;
  const { data } = await supabaseAdmin().from("ig_replies").select("*").order("created_at", { ascending: false }).limit(100);
  return Response.json({ ligado: process.env.ATENDENTE_IG === "on", rodou: run, respostas: data ?? [] });
}
