import { generateCopy } from "@/lib/copy";

// Ferramenta grátis "Gerador de ganchos para TikTok Shop" (24/12): atrai quem busca no Google
// e leva para o teste. Modelo barato (Haiku) e limite por IP e por dia para não virar custo.
const MODELO = process.env.GANCHOS_MODEL || "claude-haiku-5-5";
const POR_IP_DIA = 3;
const TETO_DIA = Number(process.env.GANCHOS_LIMITE_DIA || 300);

const porIp = new Map<string, number>();
let dia = "";
let total = 0;

function libera(ip: string) {
  const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  if (hoje !== dia) {
    dia = hoje;
    total = 0;
    porIp.clear();
  }
  const n = porIp.get(ip) || 0;
  if (n >= POR_IP_DIA || total >= TETO_DIA) return false;
  porIp.set(ip, n + 1);
  total++;
  return true;
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { produto?: string; detalhes?: string };
  const produto = String(body.produto || "").trim().slice(0, 80);
  const detalhes = String(body.detalhes || "").trim().slice(0, 300);
  if (produto.length < 3) return Response.json({ error: "Escreva o nome do produto." }, { status: 400 });
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "?";
  if (!libera(ip))
    return Response.json(
      { error: "Você já usou o gerador 3 vezes hoje. Volte amanhã, ou grave seus clipes e faça o teste grátis do Corte25." },
      { status: 429 },
    );
  const { items } = await generateCopy(produto, detalhes, 9, MODELO);
  return Response.json({ items });
}
