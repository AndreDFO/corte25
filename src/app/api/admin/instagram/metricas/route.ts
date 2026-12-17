import { connection } from "next/server";
import { isOwnerAdmin, keyMatches } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { collectInstagramMetrics } from "@/lib/instagram-metrics";

// Métricas do Instagram para o agente analista. ?coletar=1 busca na Meta agora.
// Devolve os posts e um resumo por dia da semana e faixa de horário (horário de Brasília).
const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
function faixa(h: number) {
  return h < 11 ? "manhã (até 11h)" : h < 14 ? "almoço (11-14h)" : h < 18 ? "tarde (14-18h)" : "noite (18h+)";
}

export async function GET(req: Request) {
  await connection();
  const key = req.headers.get("x-admin-key") || "";
  if (!(key && keyMatches(key)) && !(await isOwnerAdmin())) return Response.json({ error: "Acesso negado." }, { status: 403 });
  const url = new URL(req.url);
  const coleta = url.searchParams.get("coletar") ? await collectInstagramMetrics() : null;
  const db = supabaseAdmin();
  const [{ data: posts, error }, { data: conta }] = await Promise.all([
    db.from("ig_metrics").select("*").order("posted_at", { ascending: false }).limit(300),
    db.from("ig_account_daily").select("*").order("day", { ascending: false }).limit(60),
  ]);
  if (error) return Response.json({ coleta, error: error.message }, { status: 500 });
  type G = { n: number; reach: number; views: number; inter: number; saves: number; shares: number; follows: number };
  const groups: Record<string, Record<string, G>> = { dia: {}, faixa: {}, tipo: {} };
  for (const p of posts ?? []) {
    if (!p.posted_at) continue;
    const br = new Date(new Date(p.posted_at).getTime() - 3 * 3600_000);
    const keys = { dia: DIAS[br.getUTCDay()], faixa: faixa(br.getUTCHours()), tipo: p.product || "?" };
    for (const [g, k] of Object.entries(keys)) {
      const x = (groups[g][k] ||= { n: 0, reach: 0, views: 0, inter: 0, saves: 0, shares: 0, follows: 0 });
      x.n++;
      x.reach += p.reach || 0;
      x.views += p.views || 0;
      x.inter += p.total_interactions || 0;
      x.saves += p.saved || 0;
      x.shares += p.shares || 0;
      x.follows += p.follows || 0;
    }
  }
  const resumo = Object.fromEntries(
    Object.entries(groups).map(([g, v]) => [
      g,
      Object.entries(v).map(([k, x]) => ({
        grupo: k,
        posts: x.n,
        alcance_medio: Math.round(x.reach / x.n),
        views_medias: Math.round(x.views / x.n),
        interacoes_medias: Math.round((x.inter / x.n) * 10) / 10,
        taxa_interacao: x.reach ? Math.round((x.inter / x.reach) * 1000) / 10 : 0,
        salvos: x.saves,
        compartilhamentos: x.shares,
        seguidores_ganhos: x.follows,
      })),
    ]),
  );
  return Response.json({ coleta, resumo, conta, posts });
}
