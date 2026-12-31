import { agendaFail, agendaOwner, listToken, listUrl, needLogin } from "@/lib/agenda";

// Link secreto da lista, para a pessoa mandar ao Muse dela. { novo: true } troca o link (o antigo para de abrir).
export async function POST(req: Request) {
  const who = await agendaOwner();
  if (!who) return needLogin();
  try {
    const b = await req.json().catch(() => null);
    return Response.json({ url: listUrl(await listToken(who.id, b?.novo === true)) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return agendaFail(e);
  }
}
