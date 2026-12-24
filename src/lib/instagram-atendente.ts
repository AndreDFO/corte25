import Anthropic from "@anthropic-ai/sdk";
import { supabaseAdmin, supabaseConfigured } from "@/lib/supabase-admin";
import { PAGE_ID, graph, instagramAuth } from "@/lib/instagram";
import { FREE_VIDEOS, PACKAGES, SUBSCRIPTIONS, VIP_PRICE, brl } from "@/lib/pricing";

// Atendente do @corte25_ (pedido do Andre, 17/12): responde comentários e DMs de quem falou com a gente.
// Nunca curte, segue ou manda mensagem para quem não escreveu primeiro.
// Precisa das permissões instagram_manage_comments e instagram_manage_messages no token.

const MODEL = process.env.ATENDENTE_MODEL || "claude-haiku-5-5";

const SYSTEM = `Você responde, em nome do Corte25, comentários e mensagens diretas no Instagram @corte25_.
O Corte25 (corte25.com.br) faz edição de vídeo automatizada para quem vende no TikTok Shop: a pessoa sobe os clipes do produto e recebe os vídeos editados, com cortes nas pausas, legenda automática, texto na tela e música, em 9:16.
Fatos: no teste grátis a pessoa grava 9 clipes curtos do produto (3 ganchos, 3 corpos e 3 CTAs) e o Corte25 edita até ${FREE_VIDEOS} vídeos a partir deles, sem cartão. O que é grátis é a EDIÇÃO dos clipes que ela gravar: nunca diga "ganhe 25 vídeos grátis", diga "ganhe até 25 edições em vídeo grátis". Pacotes avulsos: ${PACKAGES.map((p) => `${p.credits * 25} vídeos por ${p.price}`).join("; ")} (gerando 25 de uma vez ganha +2 grátis). Assinaturas mensais a partir de ${brl(SUBSCRIPTIONS[0].value)}. VIP ${brl(VIP_PRICE)}/mês. Pagamento por Pix, cartão ou boleto. Programa de afiliados: 15% nas 3 primeiras compras de cada indicado e 3% para sempre (corte25.com.br/afiliados).
Regras:
- Responda o que a pessoa perguntou de verdade (preço, como funciona, se precisa aparecer...), não um texto pronto.
- Português do Brasil, simpático e curto: no máximo 2 frases em comentários, 4 em DMs. No máximo 1 emoji.
- Sempre que fizer sentido, indique o link: corte25.com.br (ou /planos, /afiliados).
- Nunca diga "multiplicar vídeos" nem "multiplicador". Diga "25 vídeos + 2 grátis", nunca "27 vídeos".
- Não prometa que evita banimento nem ganhos de dinheiro. Não invente recursos, prazos ou preços.
- Se for elogio simples, agradeça. Se for dúvida técnica difícil, reclamação séria, pedido de reembolso ou algo que você não sabe, diga que o time vai responder por DM ou pelo botão de suporte do site.
- Se a pessoa escrever "EDITA" (ou pedir o link, "quero", "como funciona", "teste"), é quem veio do anúncio: na DM, mande o link https://corte25.com.br/comecar?utm_source=ig sozinho numa linha (passo a passo do teste: grava os clipes e ganha até ${FREE_VIDEOS} edições em vídeo grátis, sem cartão), diga que até 31/01 o cupom GANHE25 dá +25 vídeos em qualquer compra, e pergunte o que ela vende. Em comentário, NÃO mande para a DM (a DM do @corte25_ está bloqueada até 22/01/2027): responda ali mesmo, em 1 ou 2 frases, como funciona (grava os clipes, o Corte25 edita) e que o teste é grátis e sem cartão, e termine com "o link está na bio" ou "corte25.com.br". Varie as palavras: nunca repita a mesma resposta em comentários diferentes.
- Se a pessoa contar o que vende, dê 1 dica curta de vídeo para esse produto (gancho nos 3 primeiros segundos) e lembre do link /comecar.
- Se for spam, ofensa, golpe, propaganda de outra pessoa ou não precisar de resposta, responda exatamente: PULAR`;

async function answer(kind: "comentario" | "dm", text: string, context: string) {
  const client = new Anthropic();
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 300,
    system: SYSTEM,
    messages: [{ role: "user", content: `${kind === "dm" ? "Mensagem direta" : "Comentário"}${context ? ` (no post: "${context.slice(0, 200)}")` : ""}:\n"""${text.slice(0, 1000)}"""\nEscreva só a resposta.` }],
  });
  const out = res.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
  if (!out || /^PULAR/i.test(out)) return null;
  return out.replace(/multiplic\w*/gi, "editar").slice(0, 900);
}

async function seen(ids: string[]) {
  if (!ids.length) return new Set<string>();
  const { data } = await supabaseAdmin().from("ig_replies").select("item_id").in("item_id", ids);
  return new Set((data ?? []).map((r) => r.item_id));
}

type Comment = { id: string; text?: string; username?: string; timestamp?: string; from?: { id?: string; username?: string } };

let busy = false;
export async function runAtendente() {
  if (busy) return { ok: false, reason: "ocupado (já está rodando)" };
  if (!supabaseConfigured()) return { ok: false, reason: "sem Supabase" };
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) return { ok: false, reason: "sem chave da IA" };
  busy = true;
  const out = { comentarios: 0, dms: 0, pulados: 0, erros: [] as string[], conversas: 0, motivos: [] as string[] };
  try {
    const { token, igId } = await instagramAuth();
    const me = await graph(igId, { fields: "username", access_token: token }).catch(() => ({}) as Record<string, unknown>);
    const myName = String(me.username || "corte25_").toLowerCase();
    const since = Date.now() - 3 * 86400_000; // só o que chegou nos últimos 3 dias

    // Comentários nos posts das últimas semanas.
    const media = await graph(`${igId}/media`, { fields: "id,caption,timestamp", limit: "15", access_token: token });
    for (const m of (media.data as { id: string; caption?: string }[]) || []) {
      let comments: Comment[] = [];
      try {
        const c = await graph(`${m.id}/comments`, { fields: "id,text,username,timestamp", limit: "50", access_token: token });
        comments = (c.data as Comment[]) || [];
      } catch (e) {
        out.erros.push((e as Error).message.slice(0, 120));
        break; // sem permissão de comentários: não insiste nos outros posts
      }
      const fresh = comments.filter((c) => (c.username || "").toLowerCase() !== myName && (!c.timestamp || new Date(c.timestamp).getTime() >= since));
      const done = await seen(fresh.map((c) => c.id));
      for (const c of fresh) {
        if (done.has(c.id)) continue;
        const reply = await answer("comentario", c.text || "", m.caption || "");
        // Grava antes de responder: nunca responde duas vezes o mesmo comentário.
        const { error } = await supabaseAdmin()
          .from("ig_replies")
          .insert({ item_id: c.id, kind: "comentario", media_id: m.id, from_user: c.username ?? null, text: c.text ?? null, reply, status: reply ? "respondido" : "pulado" });
        if (error) continue;
        if (!reply) {
          out.pulados++;
          continue;
        }
        try {
          await graph(`${c.id}/replies`, { message: reply, access_token: token }, "POST");
          out.comentarios++;
        } catch (e) {
          await supabaseAdmin().from("ig_replies").update({ status: "erro" }).eq("item_id", c.id);
          out.erros.push((e as Error).message.slice(0, 120));
        }
      }
    }

    // DMs: responde a última mensagem de cada conversa, se veio da outra pessoa.
    try {
      const conv = await graph(`${PAGE_ID}/conversations`, {
        platform: "instagram",
        fields: "id,updated_time,messages.limit(1){id,message,from,created_time}",
        limit: "25",
        access_token: token,
      });
      const lista = (conv.data as { messages?: { data?: { id: string; message?: string; from?: { id: string; username?: string }; created_time?: string }[] } }[]) || [];
      out.conversas = lista.length;
      // Motivo de cada conversa pulada (sem texto da mensagem), para achar por que uma DM não foi respondida.
      const pular = (m: string) => out.motivos.length < 25 && out.motivos.push(m);
      for (const cv of lista) {
        const msg = cv.messages?.data?.[0];
        if (!msg) { pular("sem mensagem"); continue; }
        const quem = msg.from?.username || msg.from?.id || "?";
        if (!msg.from?.id || msg.from.id === igId || (msg.from.username || "").toLowerCase() === myName) { pular(`${quem}: última é nossa`); continue; }
        if (!msg.message) { pular(`${quem}: sem texto (anexo/anúncio)`); continue; }
        if (msg.created_time && new Date(msg.created_time).getTime() < Date.now() - 23 * 3600_000) { pular(`${quem}: mais de 23 h`); continue; } // janela de 24 h da Meta
        if ((await seen([msg.id])).size) { pular(`${quem}: já respondida`); continue; }
        const reply = await answer("dm", msg.message, "");
        const { error } = await supabaseAdmin()
          .from("ig_replies")
          .insert({ item_id: msg.id, kind: "dm", from_user: msg.from.username ?? msg.from.id, text: msg.message, reply, status: reply ? "respondido" : "pulado" });
        if (error) continue;
        if (!reply) {
          out.pulados++;
          continue;
        }
        try {
          await graph(`${PAGE_ID}/messages`, { recipient: JSON.stringify({ id: msg.from.id }), message: JSON.stringify({ text: reply }), access_token: token }, "POST");
          out.dms++;
        } catch (e) {
          await supabaseAdmin().from("ig_replies").update({ status: "erro" }).eq("item_id", msg.id);
          out.erros.push((e as Error).message.slice(0, 120));
        }
      }
    } catch (e) {
      out.erros.push(`DMs: ${(e as Error).message.slice(0, 120)}`);
    }
    return { ok: true, ...out };
  } catch (e) {
    return { ok: false, reason: (e as Error).message, ...out };
  } finally {
    busy = false;
  }
}

// Liga só com ATENDENTE_IG=on no Railway (assim o Andre decide quando começa).
export function startAtendente() {
  if (process.env.ATENDENTE_IG !== "on") return;
  const t = setInterval(() => runAtendente().catch(() => {}), 10 * 60_000);
  t.unref?.();
}
