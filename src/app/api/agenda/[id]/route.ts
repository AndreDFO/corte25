import { AgendaError, agendaFail, agendaOwner, editAgenda, needLogin, parseWhen, removePosts } from "@/lib/agenda";

type Ctx = { params: Promise<{ id: string }> };

// Muda o horário ou marca/desmarca como postado.
export async function PATCH(req: Request, ctx: Ctx) {
  const who = await agendaOwner();
  if (!who) return needLogin();
  try {
    const { id } = await ctx.params;
    const b = await req.json().catch(() => null);
    const post = await editAgenda(who.id, (a) => {
      const p = a.posts.find((x) => x.id === id);
      if (!p) throw new AgendaError("Essa postagem não existe mais.", 404);
      if (b?.at !== undefined) p.at = parseWhen(b.at);
      if (b?.posted === true) p.postedAt = new Date().toISOString();
      if (b?.posted === false) delete p.postedAt;
      return p;
    });
    return Response.json({ ok: true, post });
  } catch (e) {
    return agendaFail(e);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const who = await agendaOwner();
  if (!who) return needLogin();
  try {
    return Response.json({ ok: true, removed: await removePosts(who.id, [(await ctx.params).id]) });
  } catch (e) {
    return agendaFail(e);
  }
}
