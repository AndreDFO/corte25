import { agendaFail, ownerOfToken, postVideo } from "@/lib/agenda";
import { serveVideo } from "@/lib/serve-video";

export async function GET(req: Request, ctx: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await ctx.params;
  const owner = await ownerOfToken(token);
  if (!owner) return new Response("não encontrado", { status: 404 });
  try {
    return await serveVideo(req, postVideo(owner, id), `corte25_${id}.mp4`);
  } catch (e) {
    return agendaFail(e);
  }
}
