import { brazil, listUrl, ownerOfToken, readAgenda } from "@/lib/agenda";

// Programação em texto simples, aberta só por quem tem o link secreto (o Muse da pessoa).
export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const headers = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
  const owner = await ownerOfToken(token);
  if (!owner) return new Response("Este link não vale mais. Peça um novo na área Postagens do Corte25.", { status: 404, headers });
  const posts = (await readAgenda(owner)).posts.filter((p) => !p.postedAt && Date.parse(p.at) > Date.now());
  const body = posts.map((p, i) => {
    const w = brazil(new Date(p.at));
    return [
      `VÍDEO ${i + 1} de ${posts.length}`,
      `Dia e hora: ${w.br} às ${w.time} (horário de Brasília)`,
      `Produto: ${p.product}`,
      ...(p.link ? [`Produto no TikTok Shop: ${p.link}`] : []),
      `Legenda: ${p.caption.replace(/\s+/g, " ")}`,
      `Arquivo do vídeo (MP4): ${listUrl(token)}/${p.id}`,
    ].join("\n");
  });
  return new Response(`Programação de postagens no TikTok: ${posts.length} vídeo${posts.length === 1 ? "" : "s"}\n\n${body.join("\n\n")}\n`, { headers });
}
