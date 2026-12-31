import crypto from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { currentUser } from "./auth";
import { sendAgendaEmail, smtpReady } from "./emails";
import { DATA_DIR, jobDir, loadJob, type Variation } from "./jobs";
import { MAX_DAYS, MAX_QUEUE } from "./agenda-plan";
import { SITE } from "./site";
import { supabaseConfigured } from "./supabase-admin";

// Área Postagens (pedido do Andre, 31/12/2026): a pessoa programa o dia e a hora de cada vídeo.
// O vídeo programado é COPIADO para data/agenda/<conta>/, porque o lote original some em 24 h.
// Quem posta é a pessoa (1 toque) ou o Muse dela (link da lista): pela API do TikTok não dá para pôr o link do produto.
const ROOT = path.join(DATA_DIR, "agenda");
const LINKS = path.join(ROOT, "_links");
const KEEP_POSTED_MS = 24 * 3600_000; // já postado: apaga o arquivo 1 dia depois
const KEEP_LATE_MS = 3 * 24 * 3600_000; // passou da hora e ninguém marcou: guarda mais 3 dias
const MIN_FREE_BYTES = 1024 ** 3; // sempre sobra 1 GB no disco para gerar vídeos

export interface Post {
  id: string;
  at: string;
  jobId: string;
  file: string;
  product: string;
  link?: string; // link (ou nome) do produto no TikTok Shop
  hook: string;
  recipe: string;
  caption: string;
  postedAt?: string;
}
export interface Agenda {
  email: string | null; // para onde vai o resumo do dia
  emailOn: boolean;
  lastMail?: string; // AAAA-MM-DD (Brasília)
  token?: string; // link secreto da lista (Muse)
  posts: Post[];
}

export class AgendaError extends Error {
  constructor(message: string, public status = 400, public code?: string) {
    super(message);
  }
}

const ownerDir = (owner: string) => {
  if (!/^[a-z0-9-]{5,40}$/i.test(owner)) throw new AgendaError("conta inválida");
  return path.join(ROOT, owner);
};
export const postVideo = (owner: string, id: string) => {
  if (!/^[a-f0-9]{16}$/.test(id)) throw new AgendaError("não encontrado", 404);
  return path.join(ownerDir(owner), `${id}.mp4`);
};

// Conta atual. Sem Supabase (PC de teste) tudo vai para uma conta "local".
export async function agendaOwner(): Promise<{ id: string; email: string | null } | null> {
  if (!supabaseConfigured()) return { id: "local", email: null };
  const u = await currentUser().catch(() => null);
  return u ? { id: u.id, email: u.email ?? null } : null;
}

export async function readAgenda(owner: string): Promise<Agenda> {
  let raw: string;
  try {
    raw = await fs.readFile(path.join(ownerDir(owner), "agenda.json"), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { email: null, emailOn: true, posts: [] };
    throw e;
  }
  return JSON.parse(raw) as Agenda;
}

// Uma alteração por vez em cada conta.
const locks = new Map<string, Promise<unknown>>();
export function editAgenda<T>(owner: string, fn: (a: Agenda) => Promise<T> | T): Promise<T> {
  const run = (locks.get(owner) ?? Promise.resolve()).then(async () => {
    const a = await readAgenda(owner);
    const r = await fn(a);
    const dir = ownerDir(owner);
    await fs.mkdir(dir, { recursive: true });
    a.posts.sort((x, y) => x.at.localeCompare(y.at));
    const file = path.join(dir, "agenda.json");
    await fs.writeFile(`${file}.tmp`, JSON.stringify(a, null, 2));
    await fs.rename(`${file}.tmp`, file);
    return r;
  });
  const settled = run.catch(() => {});
  locks.set(owner, settled);
  settled.then(() => locks.get(owner) === settled && locks.delete(owner));
  return run;
}

export function parseWhen(v: unknown): string {
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  if (!Number.isFinite(t)) throw new AgendaError("Data ou hora inválida.");
  if (t < Date.now() - 5 * 60_000) throw new AgendaError("Escolha um horário que ainda não passou.");
  if (t > Date.now() + (MAX_DAYS + 1) * 24 * 3600_000)
    throw new AgendaError(`Dá para programar até ${MAX_DAYS} dias para a frente. Aumente os vídeos por dia.`);
  return new Date(t).toISOString();
}

export interface NewPost {
  jobId: string;
  file: string;
  at: string;
  link?: string;
}

export async function addPosts(who: { id: string; email: string | null }, items: NewPost[], moves: { id: string; at: string }[]) {
  return editAgenda(who.id, async (a) => {
    const pending = a.posts.filter((p) => !p.postedAt).length;
    if (pending + items.length > MAX_QUEUE)
      throw new AgendaError(`Dá para deixar até ${MAX_QUEUE} vídeos programados por conta. Você já tem ${pending}.`);
    // Confere tudo antes de copiar.
    const jobs = new Map<string, Awaited<ReturnType<typeof loadJob>>>();
    const ready: { post: Post; src: string }[] = [];
    let bytes = 0;
    const seen = new Set(a.posts.map((p) => `${p.jobId}/${p.file}`));
    for (const it of items) {
      const jobId = String(it.jobId);
      if (!/^[a-f0-9]{16}$/.test(jobId) || !/^video_\d{2}(_narrado)?\.mp4$/.test(String(it.file))) throw new AgendaError("Vídeo inválido.");
      if (!jobs.has(jobId)) jobs.set(jobId, await loadJob(jobId));
      const job = jobs.get(jobId);
      if (!job) throw new AgendaError("Um dos lotes já passou das 24 horas e foi apagado. Atualize a página e monte de novo.", 410);
      if (supabaseConfigured() && job.ownerId !== who.id) throw new AgendaError("Um dos lotes é de outra conta.", 403);
      if (job.plan !== "full" || job.demo)
        throw new AgendaError("Os vídeos do teste grátis saem com marca d'água e não podem ser programados. Gere um lote completo.", 402, "pagar");
      const v = job.variations.find((x: Variation) => x.status === "done" && (x.file === it.file || (x.narrated && x.file.replace(/\.mp4$/, "_narrado.mp4") === it.file)));
      if (!v) throw new AgendaError("Um dos vídeos não está pronto.");
      const key = `${jobId}/${it.file}`;
      if (seen.has(key)) throw new AgendaError("Um dos vídeos já foi programado. Atualize a página e monte de novo.", 409);
      seen.add(key);
      const src = path.join(jobDir(jobId), "outputs", it.file);
      bytes += (await fs.stat(src)).size;
      ready.push({
        src,
        post: {
          id: crypto.randomBytes(8).toString("hex"),
          at: parseWhen(it.at),
          jobId,
          file: it.file,
          product: job.product,
          link: String(it.link || "").trim().slice(0, 400) || undefined,
          hook: v.hook,
          recipe: v.recipe,
          caption: `${v.caption} ${v.hashtags.map((h) => "#" + h).join(" ")}`.trim(),
        },
      });
    }
    const moved = moves.map((m) => {
      const p = a.posts.find((x) => x.id === m.id && !x.postedAt);
      if (!p) throw new AgendaError("Sua programação mudou em outra tela. Atualize a página.", 409);
      return { p, at: parseWhen(m.at) };
    });
    const dir = ownerDir(who.id);
    await fs.mkdir(dir, { recursive: true });
    const disk = await fs.statfs(dir);
    if (disk.bavail * disk.bsize - bytes < MIN_FREE_BYTES) {
      console.error("[agenda] disco quase cheio: não coube", ready.length, "vídeos");
      throw new AgendaError("Estamos sem espaço para guardar tantos vídeos agora. Programe menos vídeos ou tente mais tarde.", 507);
    }
    const copied: string[] = [];
    try {
      for (const { src, post } of ready) {
        const dst = postVideo(who.id, post.id);
        copied.push(dst);
        await fs.copyFile(src, dst);
      }
    } catch (e) {
      await Promise.all(copied.map((f) => fs.rm(f, { force: true })));
      throw e;
    }
    for (const { p, at } of moved) p.at = at;
    a.posts.push(...ready.map((r) => r.post));
    a.email = who.email;
    // Programou hoje depois das 7h: a pessoa acabou de ver a lista, o resumo começa amanhã.
    if (brazil().hour >= MAIL_HOUR) a.lastMail = brazil().day;
    return ready.length;
  });
}

export async function removePosts(owner: string, ids: string[] | "pendentes") {
  return editAgenda(owner, async (a) => {
    const gone = a.posts.filter((p) => (ids === "pendentes" ? !p.postedAt : ids.includes(p.id)));
    await Promise.all(gone.map((p) => fs.rm(postVideo(owner, p.id), { force: true })));
    a.posts = a.posts.filter((p) => !gone.includes(p));
    return gone.length;
  });
}

// ── Lista para o Muse: um link secreto que abre a programação sem login ──
export const listUrl = (token: string) => `${SITE}/api/lista/${token}`;

export async function listToken(owner: string, renew = false): Promise<string> {
  return editAgenda(owner, async (a) => {
    if (a.token && !renew) return a.token;
    if (a.token) await fs.rm(path.join(LINKS, a.token), { force: true });
    a.token = crypto.randomBytes(20).toString("hex");
    await fs.mkdir(LINKS, { recursive: true });
    await fs.writeFile(path.join(LINKS, a.token), owner);
    return a.token;
  });
}
export async function ownerOfToken(token: string): Promise<string | null> {
  if (!/^[a-f0-9]{40}$/.test(token)) return null;
  const owner = await fs.readFile(path.join(LINKS, token), "utf8").catch(() => null);
  return owner && (await readAgenda(owner)).token === token ? owner : null;
}

// ── Rotina: resumo do dia por e-mail e limpeza dos vídeos antigos ──
const MAIL_HOUR = 7;
export function brazil(d = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return { day: `${p.year}-${p.month}-${p.day}`, br: `${p.day}/${p.month}/${p.year}`, time: `${p.hour}:${p.minute}`, hour: Number(p.hour) };
}

export async function agendaTick() {
  const owners = (await fs.readdir(ROOT).catch(() => [] as string[])).filter((n) => n !== "_links");
  const now = Date.now();
  const { day, hour } = brazil();
  for (const owner of owners) {
    try {
      const a = await readAgenda(owner);
      const old = a.posts.filter((p) => (p.postedAt ? now - Date.parse(p.postedAt) > KEEP_POSTED_MS : now - Date.parse(p.at) > KEEP_LATE_MS));
      if (old.length) await removePosts(owner, old.map((p) => p.id));
      const today = a.posts.filter((p) => !p.postedAt && brazil(new Date(p.at)).day === day && Date.parse(p.at) > now);
      if (hour < MAIL_HOUR || a.lastMail === day || !a.emailOn || !a.email || !today.length || !smtpReady()) continue;
      // Marca antes de enviar: se o envio falhar, não manda duas vezes.
      await editAgenda(owner, (x) => void (x.lastMail = day));
      await sendAgendaEmail(a.email, today.map((p) => ({ time: brazil(new Date(p.at)).time, product: p.product })));
    } catch (e) {
      console.warn("[agenda]", owner, (e as Error).message);
    }
  }
}

export function startAgenda() {
  const run = () => agendaTick().catch((e) => console.warn("[agenda]", (e as Error).message));
  run();
  setInterval(run, 10 * 60_000).unref?.();
}

export function agendaFail(e: unknown) {
  if (e instanceof AgendaError) return Response.json({ error: e.message, code: e.code }, { status: e.status });
  console.error("[agenda]", e);
  return Response.json({ error: "Não deu certo agora. Tente de novo em instantes." }, { status: 500 });
}
export const needLogin = () => Response.json({ error: "Entre na sua conta para programar as postagens.", code: "login" }, { status: 401 });
