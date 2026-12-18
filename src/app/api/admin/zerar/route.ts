import { connection } from "next/server";
import { isOwnerAdmin, keyMatches } from "@/lib/admin";
import { getStatsSince, setStatsSince } from "@/lib/stats-since";

// Zera os contadores do admin (vendas, testes grátis, contas, vídeos): passam a contar só a partir de agora.
// Nada é apagado do banco. GET mostra a data atual; POST zera.
async function allowed(req: Request) {
  const key = req.headers.get("x-admin-key") || "";
  return (key && keyMatches(key)) || (await isOwnerAdmin());
}

export async function GET(req: Request) {
  await connection();
  if (!(await allowed(req))) return Response.json({ error: "Acesso negado." }, { status: 403 });
  return Response.json({ desde: (await getStatsSince()) || null });
}

export async function POST(req: Request) {
  await connection();
  if (!(await allowed(req))) return Response.json({ error: "Acesso negado." }, { status: 403 });
  const now = new Date().toISOString();
  await setStatsSince(now);
  return Response.json({ ok: true, desde: now });
}
