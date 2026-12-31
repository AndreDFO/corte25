import { connection } from "next/server";
import { AgendaError, addPosts, agendaFail, agendaOwner, editAgenda, needLogin, readAgenda, removePosts } from "@/lib/agenda";
import { MAX_QUEUE } from "@/lib/agenda-plan";

const headers = { "Cache-Control": "no-store" };

export async function GET() {
  await connection();
  const who = await agendaOwner();
  if (!who) return Response.json({ logged: false, posts: [] }, { headers });
  const a = await readAgenda(who.id);
  return Response.json({ logged: true, emailOn: a.emailOn, hasEmail: Boolean(who.email), posts: a.posts }, { headers });
}

// Salva a programação: vídeos novos (items) e novos horários dos que já estavam programados (moves).
export async function POST(req: Request) {
  const who = await agendaOwner();
  if (!who) return needLogin();
  try {
    const b = await req.json().catch(() => null);
    const items = Array.isArray(b?.items) ? b.items : [];
    const moves = Array.isArray(b?.moves) ? b.moves : [];
    if (!items.length) throw new AgendaError("Escolha pelo menos um vídeo.");
    if (items.length > MAX_QUEUE || moves.length > MAX_QUEUE) throw new AgendaError(`No máximo ${MAX_QUEUE} vídeos.`);
    return Response.json({ ok: true, added: await addPosts(who, items, moves) }, { headers });
  } catch (e) {
    return agendaFail(e);
  }
}

// Liga ou desliga o resumo do dia por e-mail.
export async function PATCH(req: Request) {
  const who = await agendaOwner();
  if (!who) return needLogin();
  try {
    const b = await req.json().catch(() => null);
    await editAgenda(who.id, (a) => void (a.emailOn = b?.emailOn === true));
    return Response.json({ ok: true }, { headers });
  } catch (e) {
    return agendaFail(e);
  }
}

// Cancela tudo que ainda não foi postado.
export async function DELETE() {
  const who = await agendaOwner();
  if (!who) return needLogin();
  try {
    return Response.json({ ok: true, removed: await removePosts(who.id, "pendentes") }, { headers });
  } catch (e) {
    return agendaFail(e);
  }
}
