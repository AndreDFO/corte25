import { canAccessJob, forbidden } from "@/lib/job-access";
import path from "path";
import { jobDir, loadJob } from "@/lib/jobs";
import { serveVideo } from "@/lib/serve-video";

export async function GET(req: Request, ctx: { params: Promise<{ id: string; file: string }> }) {
  const { id, file } = await ctx.params;
  if (!/^[a-f0-9]{16}$/.test(id) || !/^video_\d{2}(_narrado)?\.mp4$/.test(file))
    return new Response("não encontrado", { status: 404 });
  const job = await loadJob(id);
  if (!job) return new Response("não encontrado", { status: 404 });
  if (!(await canAccessJob(job))) return forbidden();
  return serveVideo(req, path.join(jobDir(id), "outputs", file), new URL(req.url).searchParams.has("download") ? file : undefined);
}
