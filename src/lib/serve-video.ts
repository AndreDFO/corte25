import { createReadStream, promises as fs } from "fs";
import { Readable } from "stream";

// Entrega um MP4 do disco, com suporte a "range" (necessário para tocar no iPhone).
export async function serveVideo(req: Request, full: string, downloadName?: string) {
  let size: number;
  try {
    size = (await fs.stat(full)).size;
  } catch {
    return new Response("não encontrado", { status: 404 });
  }
  const headers: Record<string, string> = {
    "Content-Type": "video/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-store",
  };
  if (downloadName) headers["Content-Disposition"] = `attachment; filename="${downloadName}"`;

  const m = req.headers.get("range")?.match(/bytes=(\d*)-(\d*)/);
  if (m && (m[1] || m[2])) {
    const start = Math.max(0, m[1] ? Number(m[1]) : size - Number(m[2]));
    const end = Math.min(size - 1, m[1] && m[2] ? Number(m[2]) : size - 1);
    if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    const stream = Readable.toWeb(createReadStream(full, { start, end })) as ReadableStream;
    return new Response(stream, {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    });
  }
  const stream = Readable.toWeb(createReadStream(full)) as ReadableStream;
  return new Response(stream, { headers: { ...headers, "Content-Length": String(size) } });
}
