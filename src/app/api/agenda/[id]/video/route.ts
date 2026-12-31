import { agendaFail, agendaOwner, needLogin, postVideo } from "@/lib/agenda";
import { serveVideo } from "@/lib/serve-video";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const who = await agendaOwner();
  if (!who) return needLogin();
  try {
    const { id } = await ctx.params;
    return await serveVideo(req, postVideo(who.id, id), new URL(req.url).searchParams.has("download") ? `corte25_${id}.mp4` : undefined);
  } catch (e) {
    return agendaFail(e);
  }
}
