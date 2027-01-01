import { promises as fs } from "fs";
import path from "path";
import { DATA_DIR } from "./jobs";
import { listLeads } from "./leads";

// SMS para os contatos do teste grátis, em nome do Corte25 (pedido do Andre, 31/12/2026):
// nada sai do WhatsApp pessoal dele. Envio pela API de SMS do Brevo (mesma BREVO_API_KEY do e-mail),
// com créditos de SMS comprados no Brevo. Cada número recebe cada campanha uma vez só.
const FILE = path.join(DATA_DIR, "sms-enviados.json");

export const SMS_CAMPAIGN = "MAIS54";
// Sem acento e sem emoji: assim cabe em 1 SMS (até 160 caracteres) e sai mais barato.
export const SMS_TEXT =
  "Corte25: presente pra voce! +54 edicoes de video gratis. Crie sua conta em https://corte25.com.br/conta e use o cupom MAIS54 ate 31/01. SAIR p/ parar";

type Sent = Record<string, Record<string, string>>; // número → campanha → data do envio

let lock = Promise.resolve();
async function readSent(): Promise<Sent> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8"));
  } catch {
    return {};
  }
}
function markSent(n: string) {
  const run = lock.then(async () => {
    const s = await readSent();
    s[n] = { ...(s[n] || {}), [SMS_CAMPAIGN]: new Date().toISOString() };
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(FILE + ".tmp", JSON.stringify(s, null, 2));
    await fs.rename(FILE + ".tmp", FILE);
  });
  lock = run.catch(() => {});
  return run;
}

export const smsReady = () => Boolean(process.env.BREVO_API_KEY);

// Horário permitido para SMS de marketing no Brasil (regra do Brevo): seg-sex 8h-20h, sáb 8h-14h.
export function smsHourOk(now = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short", hour: "numeric", hour12: false })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  const h = Number(p.hour) % 24;
  if (p.weekday === "Sun") return false;
  if (p.weekday === "Sat") return h >= 8 && h < 14;
  return h >= 8 && h < 20;
}

export async function smsStatus() {
  const [leads, sent] = await Promise.all([listLeads(), readSent()]);
  const numbers = [...new Set(leads.map((l) => l.whatsapp))];
  const done = numbers.filter((n) => sent[n]?.[SMS_CAMPAIGN]);
  return { total: numbers.length, sent: done.length, pending: numbers.length - done.length, sentSet: new Set(done) };
}

async function sendOne(n: string) {
  const r = await fetch("https://api.brevo.com/v3/transactionalSMS/sms", {
    method: "POST",
    headers: { "api-key": process.env.BREVO_API_KEY!, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: process.env.SMS_SENDER || "Corte25", recipient: n, content: SMS_TEXT, type: "marketing", unicodeEnabled: false, tag: SMS_CAMPAIGN }),
    signal: AbortSignal.timeout(20_000),
  });
  const j = (await r.json().catch(() => ({}))) as { message?: string; code?: string; remainingCredits?: number };
  if (!r.ok) throw Object.assign(new Error(j.message || `Brevo ${r.status}`), { status: r.status });
  return j.remainingCredits;
}

// Manda para quem ainda não recebeu esta campanha (ou só para os números marcados). Para no 1º erro de saldo/configuração.
export async function sendSmsCampaign(opts: { test?: string; only?: string[] } = {}) {
  const { sentSet } = await smsStatus();
  const leads = await listLeads();
  let targets = opts.test ? [opts.test] : [...new Set(leads.map((l) => l.whatsapp))].filter((n) => !sentSet.has(n));
  if (!opts.test && opts.only) {
    const pick = new Set(opts.only);
    targets = targets.filter((n) => pick.has(n));
  }
  let ok = 0;
  let credits: number | undefined;
  const errors: string[] = [];
  const sent: string[] = [];
  for (const n of targets) {
    try {
      credits = await sendOne(n);
      if (!opts.test) {
        await markSent(n);
        sent.push(n);
      }
      ok++;
    } catch (e) {
      const err = e as Error & { status?: number };
      errors.push(`${n.slice(-4)}: ${err.message}`);
      console.error("[sms] falhou", n.slice(-4), err.message);
      if (err.status === 401 || err.status === 402 || err.status === 403) break;
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return { ok, tried: targets.length, errors, credits, sent };
}
