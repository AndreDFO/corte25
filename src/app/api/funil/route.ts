import { connection } from "next/server";
import { PASSOS, contar, type Passo } from "@/lib/funil";

// Recebe os passos do funil (src/lib/funil-client.ts). Limite simples por IP para ninguém inflar os números.
const porIp = new Map<string, { n: number; t: number }>();

export async function POST(req: Request) {
  await connection();
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "?";
  const now = Date.now();
  const c = porIp.get(ip);
  if (c && now - c.t < 3600_000) {
    if (c.n >= 60) return Response.json({ ok: false }, { status: 429 });
    c.n++;
  } else porIp.set(ip, { n: 1, t: now });
  if (porIp.size > 5000) porIp.clear();

  const body = (await req.json().catch(() => ({}))) as { passo?: string; origem?: string };
  if (!PASSOS.includes(body.passo as Passo)) return Response.json({ ok: false }, { status: 400 });
  const origem = String(body.origem || "direto").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 30) || "direto";
  try {
    await contar(body.passo as Passo, origem);
  } catch {
    /* sem Supabase (PC de teste): ignora */
  }
  return Response.json({ ok: true });
}
