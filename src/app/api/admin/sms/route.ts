import { connection } from "next/server";
import { isAdmin } from "@/lib/admin";
import { normalizeWhatsapp } from "@/lib/leads";
import { sendSmsCampaign, smsHourOk, smsReady } from "@/lib/sms";

// Botão em Contatos: manda o SMS do cupom para quem ainda não recebeu (ou um teste para 1 número).
export async function POST(req: Request) {
  await connection();
  if (!(await isAdmin())) return Response.json({ error: "Acesso negado." }, { status: 403 });
  if (!smsReady()) return Response.json({ error: "Falta a BREVO_API_KEY no Railway." }, { status: 400 });
  const body = (await req.json().catch(() => ({}))) as { teste?: string; numeros?: string[] };
  const test = body.teste ? normalizeWhatsapp(body.teste) : null;
  if (body.teste && !test) return Response.json({ error: "Número de teste inválido." }, { status: 400 });
  if (!test && !smsHourOk())
    return Response.json({ error: "SMS de propaganda só pode sair de segunda a sexta, das 8h às 20h, e sábado das 8h às 14h (Brasília)." }, { status: 400 });
  const only = Array.isArray(body.numeros) ? body.numeros.filter((n) => typeof n === "string") : undefined;
  if (!test && only && only.length === 0) return Response.json({ error: "Marque pelo menos um contato." }, { status: 400 });
  const r = await sendSmsCampaign({ test: test || undefined, only });
  return Response.json(r);
}
