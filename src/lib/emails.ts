import { createHmac } from "crypto";
import nodemailer from "nodemailer";
import { supabaseAdmin, supabaseConfigured } from "@/lib/supabase-admin";
import { SITE } from "@/lib/site";
import { FREE_VIDEOS, PACKAGES } from "@/lib/pricing";

// Agente de recuperação (pedido do Andre, 17/12): quem criou conta e ainda não comprou recebe
// 3 e-mails curtos, 1, 3 e 7 dias depois do cadastro. Para na hora que a pessoa compra ou pede para sair.
// Envio por SMTP (e-mail da Hostinger). Variáveis no Railway:
//   SMTP_HOST (padrão smtp.hostinger.com), SMTP_PORT (padrão 465), SMTP_USER, SMTP_PASS, EMAIL_FROM (opcional)
// Sem SMTP_USER/SMTP_PASS nada é enviado.

const PAID = ["CONFIRMED", "RECEIVED"];
const STEPS = [
  { kind: "d1", minH: 24, maxH: 72 },
  { kind: "d3", minH: 72, maxH: 144 },
  { kind: "d7", minH: 168, maxH: 240 },
] as const;

// Railway (plano Hobby) bloqueia SMTP de saída: com BREVO_API_KEY o envio vai pela API HTTP do Brevo.
export function smtpReady() {
  return Boolean(process.env.BREVO_API_KEY || (process.env.SMTP_USER && process.env.SMTP_PASS));
}

type Mail = { from: string; to: string; subject: string; html?: string; text?: string; headers?: Record<string, string> };
function parseFrom(from: string) {
  const m = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return m ? { name: m[1].trim() || undefined, email: m[2].trim() } : { email: from.trim() };
}
async function sendMail(m: Mail): Promise<{ messageId: string }> {
  const key = process.env.BREVO_API_KEY;
  if (key) {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ sender: parseFrom(m.from), to: [{ email: m.to }], subject: m.subject, htmlContent: m.html, textContent: m.text, headers: m.headers }),
      signal: AbortSignal.timeout(20_000),
    });
    const j = (await r.json().catch(() => ({}))) as { messageId?: string; message?: string };
    if (!r.ok) throw new Error(`Brevo ${r.status}: ${j.message || "erro"}`);
    return { messageId: String(j.messageId || "") };
  }
  return transport().sendMail(m);
}

function transport() {
  const port = Number(process.env.SMTP_PORT || 465);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.hostinger.com",
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 20_000,
  });
}

const secret = () => process.env.ADMIN_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "corte25";
export const optOutToken = (userId: string) => createHmac("sha256", secret()).update(`sair:${userId}`).digest("hex").slice(0, 24);
const optOutUrl = (userId: string) => `${SITE}/api/email/sair?u=${userId}&t=${optOutToken(userId)}`;

const utm = (kind: string) => `utm_source=email&utm_medium=recuperacao&utm_campaign=${kind}`;

function layout(body: string, userId: string) {
  return `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;color:#15150f;line-height:1.5">
<p style="font-size:22px;font-weight:900;margin:0 0 12px">corte<span style="color:#8b7bff">25</span></p>
${body}
<p style="font-size:12px;color:#888;margin-top:28px">Você recebeu este e-mail porque criou uma conta no Corte25. <a href="${optOutUrl(userId)}" style="color:#888">Não quero mais receber</a>.</p>
</div>`;
}
const btn = (href: string, txt: string) =>
  `<p><a href="${href}" style="display:inline-block;background:#c8f135;color:#15150f;font-weight:900;text-decoration:none;padding:12px 22px;border-radius:12px">${txt}</a></p>`;

function content(kind: string, name: string, userId: string) {
  const oi = name ? `Oi, ${name.split(" ")[0]}!` : "Oi!";
  const start = PACKAGES[0];
  if (kind === "d1")
    return {
      subject: "Seus vídeos editados te esperando 🎬",
      html: layout(
        `<p>${oi} Obrigado por criar sua conta no Corte25.</p>
<p>Você grava os clipes do produto e ganha <b>até ${FREE_VIDEOS} edições em vídeo grátis</b>, com todos os recursos: cortes nas pausas, legenda automática, texto na tela e música. Sobe seus clipes e o Corte25 edita tudo, já em 9:16 para o TikTok Shop.</p>
${btn(`${SITE}/?${utm(kind)}#criar`, "Testar agora")}
<p><b>Dica:</b> grave 3 começos diferentes (ganchos) para o mesmo produto. Assim você descobre qual prende mais.</p>`,
        userId,
      ),
    };
  if (kind === "d3")
    return {
      subject: "Qual gancho vende mais o seu produto?",
      html: layout(
        `<p>${oi} Quem vende no TikTok Shop sabe: o vídeo que vende nem sempre é o mais bonito, é o que prende nos primeiros segundos.</p>
<p>Com o Corte25 você posta várias versões editadas do mesmo produto, cada uma com um gancho, ritmo e texto diferentes, e vê qual vende.</p>
<p>Não sabe o que gravar? Na <b>Área Criadores</b> a IA monta o roteiro para o seu produto.</p>
${btn(`${SITE}/criadores?${utm(kind)}`, "Montar meu roteiro")}`,
        userId,
      ),
    };
  return {
    subject: `25 vídeos editados por ${start.price}`,
    html: layout(
      `<p>${oi} Passando para lembrar: o pacote para começar sai por <b>${start.price}</b> e entrega 25 vídeos editados (+2 grátis ao gerar 25 de uma vez), sem marca d'água.</p>
<p>Pagamento por Pix, cartão ou boleto. Os vídeos entram na sua conta assim que o pagamento confirma.</p>
${btn(`${SITE}/planos?${utm(kind)}`, "Ver planos")}
<p>Tem dúvida? É só responder este e-mail.</p>`,
      userId,
    ),
  };
}

let busy = false;
export async function sendRecoveryEmails(opts: { dryRun?: boolean } = {}) {
  if (busy || !supabaseConfigured()) return { ok: false, reason: "ocupado ou sem Supabase" };
  if (!smtpReady() && !opts.dryRun) return { ok: false, reason: "BREVO_API_KEY (ou SMTP_USER/SMTP_PASS) não configurados" };
  busy = true;
  try {
    const db = supabaseAdmin();
    const since = new Date(Date.now() - 240 * 3600_000).toISOString();
    const admins = (process.env.ADMIN_EMAILS || "").toLowerCase().split(/[,\s]+/).filter(Boolean);
    const [{ data: people }, { data: pays }, { data: sent }] = await Promise.all([
      db.from("profiles").select("id, email, name, created_at, email_opt_out").gte("created_at", since).limit(2000),
      db.from("payments").select("user_id, status").in("status", PAID).limit(20000),
      db.from("email_log").select("user_id, kind").gte("sent_at", since).limit(20000),
    ]);
    const buyers = new Set((pays ?? []).map((p) => p.user_id));
    const done = new Set((sent ?? []).map((s) => `${s.user_id}:${s.kind}`));
    const plan: { id: string; email: string; name: string; kind: string }[] = [];
    for (const p of people ?? []) {
      if (!p.email || p.email_opt_out || buyers.has(p.id) || admins.includes(p.email.toLowerCase())) continue;
      const ageH = (Date.now() - new Date(p.created_at).getTime()) / 3600_000;
      const step = STEPS.find((s) => ageH >= s.minH && ageH < s.maxH);
      if (step && !done.has(`${p.id}:${step.kind}`)) plan.push({ id: p.id, email: p.email, name: p.name || "", kind: step.kind });
    }
    if (opts.dryRun) return { ok: true, dryRun: true, enviaria: plan.map((x) => ({ kind: x.kind, email: x.email })) };
    const from = process.env.EMAIL_FROM || `Corte25 <${process.env.SMTP_USER}>`;
    let ok = 0;
    const errors: string[] = [];
    for (const x of plan.slice(0, 50)) {
      // Grava antes de enviar: se o envio falhar, não manda duas vezes.
      const { error } = await db.from("email_log").insert({ user_id: x.id, kind: x.kind });
      if (error) continue;
      const c = content(x.kind, x.name, x.id);
      try {
        await sendMail({ from, to: x.email, subject: c.subject, html: c.html, headers: { "List-Unsubscribe": `<${optOutUrl(x.id)}>` } });
        ok++;
      } catch (e) {
        errors.push((e as Error).message.slice(0, 120));
      }
    }
    return { ok: true, enviados: ok, pendentes: plan.length, erros: errors };
  } catch (e) {
    console.warn("[emails]", (e as Error).message);
    return { ok: false, reason: (e as Error).message };
  } finally {
    busy = false;
  }
}

export function startRecoveryEmails() {
  const t = setInterval(() => sendRecoveryEmails().catch(() => {}), 60 * 60_000);
  t.unref?.();
}

// Envio avulso pelo remetente do site (ex.: proposta de parceria escrita e aprovada pelo Andre).
// Um destinatário por vez, só texto, com limite diário para nunca virar envio em massa.
const avulsos: number[] = [];
export async function sendOneEmail(to: string, subject: string, text: string) {
  if (!smtpReady()) throw new Error("Envio de e-mail não configurado no Railway (BREVO_API_KEY).");
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(to)) throw new Error("E-mail do destinatário inválido.");
  if (!subject.trim() || !text.trim()) throw new Error("Falta assunto ou texto.");
  const now = Date.now();
  while (avulsos.length && now - avulsos[0] > 24 * 3600_000) avulsos.shift();
  if (avulsos.length >= 20) throw new Error("Limite de 20 e-mails avulsos por dia.");
  const from = process.env.EMAIL_FROM || `Corte25 <${process.env.SMTP_USER}>`;
  const info = await sendMail({ from, to, subject: subject.slice(0, 200), text: text.slice(0, 5000) });
  avulsos.push(now);
  return { id: info.messageId };
}

// Resumo do dia da área Postagens: um e-mail por dia, só para quem programou vídeos e deixou o aviso ligado.
export async function sendAgendaEmail(to: string, posts: { time: string; product: string }[]) {
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const n = `${posts.length} vídeo${posts.length === 1 ? "" : "s"}`;
  await sendMail({
    from: process.env.EMAIL_FROM || `Corte25 <${process.env.SMTP_USER}>`,
    to,
    subject: `Hoje você tem ${n} para postar 📅`,
    html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;color:#15150f;line-height:1.5">
<p style="font-size:22px;font-weight:900;margin:0 0 12px">corte<span style="color:#8b7bff">25</span></p>
<p>Sua programação de hoje (horário de Brasília):</p>
<ul>${posts.map((p) => `<li><b>${p.time}</b> · ${esc(p.product)}</li>`).join("")}</ul>
${btn(`${SITE}/postagens`, "Abrir minhas postagens")}
<p style="font-size:12px;color:#888;margin-top:28px">Para não receber mais este resumo, desmarque "Resumo do dia por e-mail" na área Postagens.</p>
</div>`,
  });
}
