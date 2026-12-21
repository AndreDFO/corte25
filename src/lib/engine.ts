import { releaseTrial } from "./trials";
import { type ChildProcess, spawn } from "child_process";
import { promises as fs } from "fs";
import path from "path";
import { DATA_DIR, Job, Variation, jobDir, loadJob, saveJob } from "./jobs";
import { generateCopy } from "./copy";
import { VIDEO_CTA_BG, VIDEO_CTA_LILAC, VIDEO_CTA_TEXT } from "./theme";
import { Word, transcribeClip, whisperAvailable } from "./transcribe";
import { buildAss } from "./captions-ass";
import { refundJobVideos } from "./credits";
import { refundVipQuota } from "./vip";
import { supabaseAdmin, supabaseConfigured } from "./supabase-admin";

const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const FFPROBE = process.env.FFPROBE_PATH || "ffprobe";
const W = 1080;
const H = 1920;
const FPS = 30;
const CONCURRENCY = Math.max(1, Number(process.env.RENDER_CONCURRENCY || 2));
const FONT_SRC = path.join(process.cwd(), "assets", "fonts", "Inter-ExtraBold.otf");

interface ClipInfo {
  file: string;
  duration: number; // duração usada (já sem as partes sem som, se o corte estiver ligado)
  hasAudio: boolean;
  offset?: number; // segundos cortados no começo (corte das partes sem som)
  keep?: [number, number][]; // trechos com som que ficam (tempo original do clipe), com o corte das partes sem som
}

// Posição de um instante do clipe original depois do corte das partes sem som.
// Instante dentro de um trecho cortado vai para o começo do trecho seguinte.
function keptTime(c: ClipInfo, t: number): number {
  if (!c.keep) return t - (c.offset ?? 0);
  let acc = 0;
  for (const [a, b] of c.keep) {
    if (t <= a) return acc;
    if (t < b) return acc + (t - a);
    acc += b - a;
  }
  return acc;
}

// Processos do FFmpeg de cada lote (pela pasta do lote), para encerrar quando o lote é cancelado.
const children = new Map<string, Set<ChildProcess>>();

function run(cmd: string, args: string[], cwd?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd, windowsHide: true });
    if (cwd) {
      if (!children.has(cwd)) children.set(cwd, new Set());
      children.get(cwd)!.add(p);
      p.on("exit", () => children.get(cwd)?.delete(p));
    }
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => {
      err += d;
      if (err.length > 20000) err = err.slice(-10000);
    });
    p.on("error", (e) =>
      reject(new Error(`Não consegui executar "${cmd}". O FFmpeg está instalado? (${e.message})`)),
    );
    p.on("close", (code) =>
      code === 0 ? resolve(out) : reject(new Error(`${cmd} saiu com código ${code}: ${err.slice(-1500)}`)),
    );
  });
}

async function probe(file: string): Promise<ClipInfo> {
  const out = await run(FFPROBE, [
    "-v", "error",
    "-show_entries", "format=duration:stream=codec_type",
    "-of", "json",
    file,
  ]);
  const j = JSON.parse(out);
  const streams: { codec_type: string }[] = j.streams || [];
  if (!streams.some((s) => s.codec_type === "video")) throw new Error(`${path.basename(file)} não tem vídeo`);
  return {
    file,
    duration: Number(j.format?.duration) || 0,
    hasAudio: streams.some((s) => s.codec_type === "audio"),
  };
}

// Gerador pseudoaleatório com semente: a mesma tarefa sempre gera as mesmas variações.
function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], r: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function wrap(text: string, max = 18): string {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > max && cur) {
      lines.push(cur);
      cur = w;
    } else cur = (cur + " " + w).trim();
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 4).join("\n");
}

interface Segment {
  clip: ClipInfo;
  input: number;
  start: number;
  dur: number; // duração final no vídeo
  speed: number;
  zoom: number;
  panX: number; // -1 a 1: para onde o enquadramento desliza dentro da sobra do zoom (0 = centro)
  panY: number;
}

export interface Recipe {
  segments: Segment[];
  total: number;
  saturation: number;
  contrast: number;
  brightness: number;
  hookStyle: number;
  hookSize: number;
  ctaStyle: number;
  ctaY: number;
  captionY: number;
  warmth: number; // -1 a 1: leve tom frio (azulado) ou quente (amarelado)
  musicOffset: number;
  fade: number; // VIP: transição suave entre os blocos (segundos de sobreposição); 0 = corte seco
}

// Transição suave (VIP, chave na tela de geração): gancho, corpo e CTA se misturam por ~0,3 s
// (imagem com xfade e som com acrossfade) em vez do corte seco.
export const TRANSITION_SEC = 0.3;

export const DURATION_OPTIONS = [15, 20, 25, 30] as const;
export type DurationMode = "auto" | "15" | "20" | "25" | "30";

export interface Combo {
  hook: number;
  body: number;
  cta: number;
}

// Todas as combinações gancho × corpo × CTA, numa ordem em que vídeos seguidos mudam o máximo possível.
export function allCombos(nh: number, nb: number, nc: number, seed: string): Combo[] {
  const r = rng(seed + ":combos");
  const list: Combo[] = [];
  for (let h = 0; h < nh; h++) for (let b = 0; b < nb; b++) for (let c = 0; c < nc; c++) list.push({ hook: h, body: b, cta: c });
  // Começa pela "diagonal" (gancho 1 + corpo 1 + CTA 1, gancho 2 + corpo 2 + CTA 2, …) e depois o resto embaralhado.
  const diag = Array.from({ length: Math.max(nh, nb, nc) }, (_, i) => ({ hook: i % nh, body: i % nb, cta: i % nc }));
  const key = (c: Combo) => `${c.hook}-${c.body}-${c.cta}`;
  const seen = new Set<string>();
  const ordered: Combo[] = [];
  for (const c of [...diag, ...shuffle(list, r)]) {
    if (!seen.has(key(c))) {
      seen.add(key(c));
      ordered.push(c);
    }
  }
  return ordered;
}

export function buildRecipe(
  blocks: { hooks: ClipInfo[]; bodies: ClipInfo[]; ctas: ClipInfo[] },
  combo: Combo,
  seed: string,
  index: number,
  maxDur: number | null,
  transition = false,
): Recipe {
  const r = rng(`${seed}:${index}`);
  const hook = blocks.hooks[combo.hook];
  const body = blocks.bodies[combo.body];
  const cta = blocks.ctas[combo.cta];
  // Edição diferente em cada vídeo (pedido do Andre 23/11): enquadramento, zoom, ritmo, cor e textos mudam
  // de um vídeo para o outro, sempre de leve. As escolhas "giram" pelo número do vídeo, então dois vídeos
  // seguidos nunca ficam com a mesma cara, e a semente do lote embaralha o resto.
  const v = variationFor(index, r);
  const speed = v.speed;
  // Gancho e CTA entram inteiros (até 8 s cada). O corpo é cortado para caber na duração máxima.
  // Com o ritmo um pouco mais rápido, cada clipe dura clipe/velocidade no vídeo final.
  const hDur = Math.min(hook.duration / speed, 8);
  // O CTA fecha o vídeo: até 12 s para não cortar a fala no fim (com duração máxima, só o que couber, no mínimo 8 s).
  const cDur = Math.min(cta.duration / speed, maxDur ? Math.max(8, Math.min(12, maxDur - hDur - 2)) : 12);
  const bFull = body.duration / speed;
  // Com transição, cada emenda sobrepõe "fade" segundos; o corpo ganha esse tempo para manter a duração escolhida.
  // Clipes muito curtos usam uma transição menor (no máximo 1/3 do clipe).
  const fade = transition ? Math.round(Math.min(TRANSITION_SEC, hDur / 3, bFull / 3, cDur / 3) * 100) / 100 : 0;
  let bDur = bFull;
  if (maxDur) bDur = Math.max(Math.min(2, bFull), Math.min(bFull, maxDur - hDur - cDur + 2 * fade));
  // Cada bloco ganha um enquadramento um pouco diferente (zoom e posição), dentro da sobra do zoom:
  // a imagem nunca sai da tela e nada fica com borda preta.
  const seg = (clip: ClipInfo, input: number, dur: number, k: number): Segment => {
    const p = PANS[(v.pan + k * 2) % PANS.length];
    return {
      clip, input, start: clip.offset ?? 0, dur, speed,
      zoom: Math.round((v.zoom + (k === 1 ? 0.015 : 0) + (r() - 0.5) * 0.01) * 1000) / 1000,
      panX: p[0] * (0.55 + r() * 0.45),
      panY: p[1] * (0.55 + r() * 0.45),
    };
  };
  const segments: Segment[] = [seg(hook, 0, hDur, 0), seg(body, 1, bDur, 1), seg(cta, 2, cDur, 2)];
  return {
    segments,
    total: Math.round((hDur + bDur + cDur - 2 * fade) * 10) / 10,
    fade,
    saturation: v.saturation,
    contrast: v.contrast,
    brightness: v.brightness,
    hookStyle: v.hookStyle,
    hookSize: v.hookSize,
    ctaStyle: v.ctaStyle,
    ctaY: v.ctaY,
    captionY: v.captionY,
    warmth: v.warmth,
    musicOffset: r() * 30,
  };
}

// Direções do enquadramento: centro, cantos e lados (x, y de -1 a 1).
const PANS: [number, number][] = [[0, 0], [-1, -0.6], [1, 0.6], [1, -0.6], [-1, 0.6], [0, -1], [0, 1], [-1, 0], [1, 0]];
// Opções que giram pelo número do vídeo. Os tamanhos das listas são primos entre si (3, 4, 5, 7…),
// então a mesma combinação de escolhas só se repete muito depois do vídeo 27.
const ZOOMS = [1.03, 1.06, 1.04, 1.08, 1.05, 1.07, 1.045]; // no máximo ~8% a mais: não corta textos perto da borda
const SPEEDS = [1, 1.03, 1.015, 1.045, 1.02];
const WARMTH = [0, 0.8, -0.7, 0.4, -0.35, 1, -1];
const HOOK_SIZES = [78, 72, 84, 76, 80];
const CTA_YS = [0.7, 0.66, 0.73];
const CAPTION_YS = [0.6, 0.56, 0.63];
export const HOOK_STYLES = 4;
export const CTA_STYLES = 3;

export function variationFor(index: number, r: () => number = Math.random) {
  const pick = <T,>(list: T[], step = 1) => list[(index * step) % list.length];
  return {
    zoom: pick(ZOOMS, 3),
    pan: index % PANS.length,
    speed: pick(SPEEDS, 2),
    saturation: 0.97 + ((index * 5) % 9) * 0.025 + r() * 0.01,
    contrast: 1 + ((index * 3) % 5) * 0.015,
    brightness: (((index * 2) % 5) - 2) * 0.012,
    warmth: pick(WARMTH, 3),
    hookStyle: index % HOOK_STYLES,
    hookSize: pick(HOOK_SIZES, 2),
    ctaStyle: Math.floor(index / 2) % CTA_STYLES,
    ctaY: pick(CTA_YS),
    captionY: pick(CAPTION_YS, 2),
  };
}

export function describeCombo(c: Combo): string {
  return `Gancho ${c.hook + 1} + Corpo ${c.body + 1} + CTA ${c.cta + 1}`;
}

const esc = (n: number) => n.toFixed(3);

async function renderVariation(
  job: Job,
  dir: string,
  v: Variation,
  rc: Recipe,
  musicFile: string | undefined,
  speech: Map<string, Word[]> | null = null,
  opts: { outFile?: string; captionSpace?: boolean } = {},
): Promise<void> {
  // Legenda automática (VIP): a fala de cada clipe aparece 1 a 3 palavras por vez, a falada em verde-limão.
  let assFile = "";
  if (job.autoCaptions && speech) {
    const words: Word[] = [];
    let offset = 0;
    for (const s of rc.segments) {
      for (const w of speech.get(s.clip.file) || []) {
        // Com o ritmo mais rápido (speed > 1), a fala chega antes: tempo no vídeo = tempo no clipe / velocidade.
        // Com o corte das partes sem som, o tempo conta só os trechos que ficaram.
        const ws = keptTime(s.clip, w.s) / s.speed;
        const we = Math.min(keptTime(s.clip, w.e) / s.speed, s.dur);
        if (we - ws < 0.05 || ws >= s.dur - 0.05) continue; // palavra que caiu num trecho cortado
        words.push({ w: w.w, s: offset + ws, e: offset + we });
      }
      offset += s.dur - rc.fade; // com transição, o próximo bloco começa "fade" segundos antes

    }
    if (words.length) {
      assFile = `legenda_${v.index}.ass`;
      await fs.writeFile(path.join(dir, assFile), buildAss(words, null, rc.captionY));
    }
  }
  const hookFile = `hook_${v.index}.txt`;
  const ctaFile = `cta_${v.index}.txt`;
  await fs.writeFile(path.join(dir, hookFile), wrap(v.hook, 18));
  await fs.writeFile(path.join(dir, ctaFile), wrap(v.cta, 24));
  if (job.plan === "free") await fs.writeFile(path.join(dir, "marca.txt"), "Corte25 · versão de teste");

  const args: string[] = ["-y", "-hide_banner", "-loglevel", "error"];
  for (const s of rc.segments) {
    // Com pausas cortadas no meio, o trecho lido do arquivo vai até o fim do último pedaço com som.
    const k = s.clip.keep;
    const span = k && k.length > 1 ? k[k.length - 1][1] - s.start : s.dur * s.speed;
    args.push("-ss", esc(s.start), "-t", esc(span + 0.1), "-i", path.relative(dir, s.clip.file));
  }
  let nextInput = rc.segments.length;
  const silentInputs: Record<number, number> = {};
  rc.segments.forEach((s, k) => {
    if (!s.clip.hasAudio) {
      args.push("-f", "lavfi", "-t", esc(s.dur + 0.1), "-i", "anullsrc=r=44100:cl=stereo");
      silentInputs[k] = nextInput++;
    }
  });
  let musicInput = -1;
  if (musicFile) {
    args.push("-stream_loop", "-1", "-ss", esc(rc.musicOffset), "-i", path.relative(dir, musicFile));
    musicInput = nextInput++;
  }

  const f: string[] = [];
  rc.segments.forEach((s, k) => {
    const zw = Math.round((W * s.zoom) / 2) * 2;
    const zh = Math.round((H * s.zoom) / 2) * 2;
    // Corte das pausas no meio da fala: pega só os trechos com som (imagem e som juntos) e emenda.
    let vIn = `[${k}:v]`;
    let aIn = s.clip.hasAudio ? `[${k}:a]` : `[${silentInputs[k]}:a]`;
    const keep = s.clip.keep;
    if (keep && keep.length > 1 && s.clip.hasAudio) {
      const n = keep.length;
      const ids = keep.map((_, j) => j);
      f.push(`[${k}:v]setpts=PTS-STARTPTS,split=${n}${ids.map((j) => `[kv${k}_${j}]`).join("")}`);
      f.push(`[${k}:a]asetpts=PTS-STARTPTS,asplit=${n}${ids.map((j) => `[ka${k}_${j}]`).join("")}`);
      keep.forEach(([a, b], j) => {
        const from = esc(Math.max(0, a - s.start));
        const to = esc(b - s.start);
        f.push(`[kv${k}_${j}]trim=start=${from}:end=${to},setpts=PTS-STARTPTS[kvt${k}_${j}]`);
        f.push(`[ka${k}_${j}]atrim=start=${from}:end=${to},asetpts=PTS-STARTPTS[kat${k}_${j}]`);
      });
      f.push(`${ids.map((j) => `[kvt${k}_${j}][kat${k}_${j}]`).join("")}concat=n=${n}:v=1:a=1[kv${k}][ka${k}]`);
      vIn = `[kv${k}]`;
      aIn = `[ka${k}]`;
    }
    f.push(
      `${vIn}setpts=(PTS-STARTPTS)/${s.speed},fps=${FPS},` +
        `scale=${zw}:${zh}:force_original_aspect_ratio=increase,` +
        // Enquadramento: desliza o recorte para um lado/canto dentro da sobra do zoom (nunca sai da imagem).
        `crop=${W}:${H}:x='(iw-ow)/2*(1+${esc(s.panX)})':y='(ih-oh)/2*(1+${esc(s.panY)})',tpad=stop_mode=clone:stop_duration=0.5,` +
        `trim=duration=${esc(s.dur)},setpts=PTS-STARTPTS,setsar=1,format=yuv420p` +
        // xfade (transição) exige taxa de quadros constante declarada; no FFmpeg 7 o setpts a deixa "1/0".
        (rc.fade > 0 ? `,settb=1/${FPS},fps=${FPS}` : "") +
        `[v${k}]`,
    );
    const aSrc = aIn;
    const tempo = s.clip.hasAudio && s.speed !== 1 ? `atempo=${s.speed},` : "";
    f.push(
      `${aSrc}${tempo}aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,` +
        `asetpts=PTS-STARTPTS,apad,atrim=duration=${esc(s.dur)}[a${k}]`,
    );
  });
  if (rc.fade > 0) {
    // Transição suave: cada bloco entra misturado com o anterior (imagem e som).
    let vPrev = "v0";
    let aPrev = "a0";
    let start = 0;
    for (let k = 1; k < rc.segments.length; k++) {
      start += rc.segments[k - 1].dur - rc.fade;
      const last = k === rc.segments.length - 1;
      const vOut = last ? "vc" : `vx${k}`;
      const aOut = last ? "ac" : `ax${k}`;
      f.push(`[${vPrev}][v${k}]xfade=transition=fade:duration=${esc(rc.fade)}:offset=${esc(start)}[${vOut}]`);
      f.push(`[${aPrev}][a${k}]acrossfade=d=${esc(rc.fade)}:c1=tri:c2=tri[${aOut}]`);
      vPrev = vOut;
      aPrev = aOut;
    }
  } else {
    const pairs = rc.segments.map((_, k) => `[v${k}][a${k}]`).join("");
    f.push(`${pairs}concat=n=${rc.segments.length}:v=1:a=1[vc][ac]`);
  }

  const T = rc.total;
  // Estilos dos textos variam por vídeo: posição e caixa do gancho, cor e altura da chamada final.
  // Sempre centralizados na horizontal e com quebra de linha, para nada ficar cortado na borda.
  const hookY = ["h*0.14", "h*0.20", "(h-text_h)/2-h*0.12", "h*0.17"][rc.hookStyle] ?? "h*0.14";
  const hookBox =
    rc.hookStyle === 1
      ? ":box=1:boxcolor=white@0.95:boxborderw=28:fontcolor=black"
      : rc.hookStyle === 3
        ? `:box=1:boxcolor=${VIDEO_CTA_BG}@0.95:boxborderw=28:fontcolor=${VIDEO_CTA_TEXT}`
        : ":fontcolor=white:borderw=9:bordercolor=black";
  const ctaBox = [
    `:fontcolor=${VIDEO_CTA_TEXT}:box=1:boxcolor=${VIDEO_CTA_BG}@0.95`,
    ":fontcolor=black:box=1:boxcolor=white@0.95",
    `:fontcolor=white:box=1:boxcolor=${VIDEO_CTA_LILAC}@0.95`,
  ][rc.ctaStyle] ?? `:fontcolor=${VIDEO_CTA_TEXT}:box=1:boxcolor=${VIDEO_CTA_BG}@0.95`;
  // Textos gravados no vídeo (gancho no início e chamada no fim). Opcional: job.captions === false tira os dois.
  const texts =
    job.captions === false
      ? ""
      : `,drawtext=fontfile=font.otf:textfile=${hookFile}:fontsize=${rc.hookSize}:line_spacing=14:text_align=C` +
        `${hookBox}:x=(w-text_w)/2:y=${hookY}:enable='lt(t,${esc(Math.min(3.2, rc.segments[0].dur))})',` +
        `drawtext=fontfile=font.otf:textfile=${ctaFile}:fontsize=64:line_spacing=10:text_align=C` +
        `${ctaBox}:boxborderw=26` +
        `:x=(w-text_w)/2:y=h*${rc.ctaY}:enable='gte(t,${esc(Math.max(0, T - Math.min(2.8, rc.segments[2].dur)))})'`;
  // Tom: desloca de leve a cor (U/V) para o quente ou o frio. lutyuv é quase de graça; colorbalance deixava o lote 2,5× mais lento.
  const wm = Math.round(Math.max(-1, Math.min(1, rc.warmth)) * 4);
  f.push(
    `[vc]eq=saturation=${esc(rc.saturation)}:contrast=${esc(rc.contrast)}:brightness=${esc(rc.brightness)}` +
      (wm ? `,lutyuv=u=val${wm > 0 ? "-" : "+"}${Math.abs(wm)}:v=val${wm > 0 ? "+" : "-"}${Math.abs(wm)}` : "") +
      texts +
      // Marca d'água do teste grátis: com legenda automática ela sobe um pouco para não ficar em cima da fala.
      (job.plan === "free"
        ? `,drawtext=fontfile=font.otf:textfile=marca.txt:fontsize=46:fontcolor=white@0.55` +
          `:borderw=3:bordercolor=black@0.4:x=(w-text_w)/2:y=h*${assFile || opts.captionSpace ? "0.47" : "0.58"}`
        : "") +
      (assFile ? `,subtitles=${assFile}:fontsdir=.` : "") +
      `[vout]`,
  );
  if (musicInput >= 0) {
    f.push(`[${musicInput}:a]volume=0.28,atrim=duration=${esc(T)},afade=t=out:st=${esc(Math.max(0, T - 1))}:d=1[am]`);
    // Ducking: a música abaixa sozinha enquanto alguém fala e volta nas pausas.
    f.push(`[ac]asplit=2[acm][acs]`);
    f.push(`[am][acs]sidechaincompress=threshold=0.02:ratio=8:attack=15:release=350[amd]`);
    f.push(`[acm][amd]amix=inputs=2:duration=first:normalize=0[aout]`);
  } else {
    f.push(`[ac]anull[aout]`);
  }

  args.push(
    "-filter_complex", f.join(";"),
    "-map", "[vout]", "-map", "[aout]",
    "-t", esc(T),
    "-c:v", "libx264", "-preset", process.env.X264_PRESET || "veryfast", "-crf", "23",
    // Limite de bitrate: arquivos menores (bom para baixar no celular), qualidade boa para o TikTok.
    "-maxrate", "6M", "-bufsize", "12M", "-profile:v", "high", "-level", "4.1",
    "-pix_fmt", "yuv420p", "-r", String(FPS),
    "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
    "-movflags", "+faststart",
    "-metadata", `title=${job.product} ${v.index + 1}`,
    path.join("outputs", opts.outFile || v.file),
  );
  await run(FFMPEG, args, dir);
}

// Modo narrador (pedido do Andre, 21/12): a legenda automática fica gravada na imagem com a fala original.
// Para trocar pela legenda da narração, refaz este vídeo igual (mesmo corte, textos, cor e música), só que
// sem a legenda da fala, em outputs/<outFile>. Devolve a altura da legenda do vídeo (captionY).
export async function renderWithoutSpeechCaptions(id: string, index: number, outFile: string): Promise<number> {
  const job = await loadJob(id);
  const v = job?.variations.find((x) => x.index === index);
  if (!job || !v) throw new Error("vídeo não encontrado");
  const dir = jobDir(id);
  await fs.copyFile(FONT_SRC, path.join(dir, "font.otf")).catch(() => {});
  const probeAll = (files: string[]) => Promise.all(files.map((f) => probe(path.join(dir, "inputs", f))));
  const blocks = {
    hooks: await probeAll(job.blocks.hooks),
    bodies: await probeAll(job.blocks.bodies),
    ctas: await probeAll(job.blocks.ctas),
  };
  const vipFor = (i: number) => job.vipLimit === undefined || i < job.vipLimit;
  const keep = (f: NonNullable<Job["vipKeep"]>[number], i: number) => vipFor(i) || Boolean(job.vipKeep?.includes(f));
  const unique = allCombos(blocks.hooks.length, blocks.bodies.length, blocks.ctas.length, "corte25");
  const combo = unique[index % unique.length];
  if (job.trimSilence && keep("silencio", index)) {
    for (const c of [blocks.hooks[combo.hook], blocks.bodies[combo.body], blocks.ctas[combo.cta]]) {
      const r = await soundBounds(c).catch(() => ({ keep: null }));
      if (!r.keep) continue;
      c.offset = r.keep[0][0];
      c.keep = r.keep;
      c.duration = Math.round(r.keep.reduce((t, [a, b]) => t + b - a, 0) * 100) / 100;
    }
  }
  const maxDur = job.durationMode && job.durationMode !== "auto" ? Number(job.durationMode) : null;
  const fade = Boolean(job.transition) && keep("transicao", index) && !v.noTransition;
  const rc = buildRecipe(blocks, combo, id, index, maxDur, fade);
  const music = job.music ? path.join(dir, "inputs", job.music) : undefined;
  await renderVariation(
    { ...job, captions: keep("textos", index) && job.captions, autoCaptions: false },
    dir, v, rc, music, null, { outFile, captionSpace: true },
  );
  return rc.captionY;
}

// Corte das partes sem som (opcional, chave na tela de geração): tira o silêncio do começo, do fim
// e as pausas longas no meio da fala, deixando uma folga para não comer as palavras.
// 25/11 (Andre: "não está cortando"): o limite fixo de -45 dB não achava silêncio em vídeo de celular
// (o ruído do ambiente fica acima disso) e só olhava começo e fim. Agora o limite se ajusta a cada
// clipe: mede o volume a cada 50 ms, compara o volume da fala com o do fundo e corta o que fica perto do fundo.
// Devolve null quando não há o que cortar (clipe sem áudio, música o tempo todo, ou corte pequeno).
const TRIM_START = 0.2; // folga antes da primeira fala do clipe
const TRIM_BEFORE = 0.12; // folga antes de cada fala depois de uma pausa cortada
const TRIM_AFTER = 0.28; // folga depois de cada fala antes de uma pausa cortada (o fim da palavra é mais baixo)
const TRIM_END = 0.5; // folga maior no fim do clipe (22/11: cortava em cima da fala)
const MIN_PAUSE = 0.5; // pausa no meio só é cortada se tiver pelo menos isso
const MIN_CONTRAST = 9; // diferença mínima (dB) entre a fala e o fundo para saber o que é silêncio
const WIN = 0.05;

// Volume (dB) a cada 50 ms. Tenta com as opções do astats que deixam mais leve e, se o FFmpeg
// do servidor não aceitar, repete com o astats simples (mesma medida).
async function rmsWindows(file: string): Promise<{ db: number[]; err: string }> {
  const tryRun = (astats: string) =>
    new Promise<string>((resolve) => {
      const p = spawn(
        FFMPEG,
        [
          "-hide_banner", "-nostats", "-i", file, "-vn", "-ac", "1",
          "-af", `aresample=16000,asetnsamples=n=${16000 * WIN}:p=0,${astats},ametadata=print:key=lavfi.astats.Overall.RMS_level`,
          "-f", "null", "-",
        ],
        { windowsHide: true },
      );
      let err = "";
      p.stderr.on("data", (d) => (err += d));
      p.on("error", (e) => resolve(String(e)));
      p.on("close", () => resolve(err));
    });
  const parse = (log: string) =>
    [...log.matchAll(/RMS_level=(\S+)/g)].map((m) => {
      const v = Number(m[1]);
      return Number.isFinite(v) ? Math.max(-120, v) : -120;
    });
  let log = await tryRun("astats=metadata=1:reset=1:measure_perchannel=none:measure_overall=RMS_level");
  let db = parse(log);
  if (db.length < 10) {
    log = await tryRun("astats=metadata=1:reset=1");
    db = parse(log);
  }
  return { db, err: db.length < 10 ? log.slice(-400) : "" };
}

interface TrimResult {
  keep: [number, number][] | null;
  info: string; // resumo para o relato e o log (o que achou e por que cortou ou não)
}

async function soundBounds(c: ClipInfo): Promise<TrimResult> {
  const name = path.basename(c.file);
  if (!c.hasAudio) return { keep: null, info: `${name}: sem áudio` };
  const dur = c.duration;
  const { db, err } = await rmsWindows(c.file);
  if (db.length < 10) return { keep: null, info: `${name}: não deu para medir o volume (${err.replace(/\s+/g, " ")})` };
  const sorted = [...db].sort((a, b) => a - b);
  const pct = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  const floor = pct(0.1);
  const loud = pct(0.95);
  const stats = `fundo ${floor.toFixed(0)} dB, fala ${loud.toFixed(0)} dB, ${dur.toFixed(1)} s`;
  // Sem diferença clara entre fala e fundo (música ou barulho o tempo todo): não corta nada.
  if (loud - floor < MIN_CONTRAST) return { keep: null, info: `${name}: som o tempo todo, nada sem som (${stats})` };
  const thr = Math.max(floor + Math.min(8, (loud - floor) / 2), loud - 30);
  // Trechos com som, juntando os que têm pausa curta entre eles.
  const voiced: [number, number][] = [];
  db.forEach((v, i) => {
    if (v < thr) return;
    const a = i * WIN;
    const last = voiced[voiced.length - 1];
    if (last && a - last[1] < MIN_PAUSE) last[1] = a + WIN;
    else voiced.push([a, a + WIN]);
  });
  // Estalo isolado (menos de 0,15 s) não é fala.
  const speech = voiced.filter(([a, b]) => b - a >= 0.15);
  if (!speech.length) return { keep: null, info: `${name}: nenhuma fala encontrada (${stats})` };
  const keep: [number, number][] = [];
  speech.forEach(([a, b], i) => {
    const from = Math.max(0, a - (i === 0 ? TRIM_START : TRIM_BEFORE));
    const to = Math.min(dur, b + (i === speech.length - 1 ? TRIM_END : TRIM_AFTER));
    const last = keep[keep.length - 1];
    if (last && from <= last[1] + 0.05) last[1] = Math.max(last[1], to);
    else keep.push([from, to]);
  });
  const round = (n: number) => Math.round(n * 100) / 100;
  const out = keep.map(([a, b]) => [round(a), round(b)] as [number, number]);
  const total = out.reduce((t, [a, b]) => t + b - a, 0);
  // Só corta se tirar pelo menos 0,2 s e sobrar pelo menos 1 s.
  if (total < 1) return { keep: null, info: `${name}: sobraria menos de 1 s, não cortou (${stats})` };
  if (dur - total < 0.2) return { keep: null, info: `${name}: sem partes sem som para tirar (${stats})` };
  return { keep: out, info: `${name}: tirou ${(dur - total).toFixed(1)} s (${stats})` };
}

// Compartilhado entre as cópias do módulo (o Next carrega a instrumentation separada das rotas).
const gRun = globalThis as unknown as { __corte25Running?: Set<string> };
const running = (gRun.__corte25Running ??= new Set<string>());

// Devolve ao saldo os vídeos pagos que não saíram. Lotes antigos (sem "charged") não devolvem nada.
async function refundFailed(job: Job, failed: number): Promise<number> {
  if (job.plan !== "full" || !job.ownerId || !job.charged || failed <= 0) return 0;
  const n = Math.min(job.charged, failed);
  if (n <= 0) return 0;
  return (await refundJobVideos(job.ownerId, job.id, n).catch((e) => {
    console.error(`[job ${job.id}] não deu para devolver ${n} vídeo(s):`, e);
    return false;
  }))
    ? n
    : 0;
}

// Ao ligar o servidor (deploy ou reinício), os lotes que estavam no meio ficariam parados para sempre.
// Recomeça uma vez os que ainda estão dentro dos 10 minutos (sem a legenda automática se tinha parado nela);
// os outros são cancelados com o saldo devolvido.
export async function resumeStuckJobs() {
  const root = path.join(DATA_DIR, "jobs");
  const ids = await fs.readdir(root).catch(() => [] as string[]);
  for (const id of ids) {
    if (!/^[a-f0-9]{16}$/.test(id) || running.has(id)) continue;
    const job = await loadJob(id).catch(() => null);
    if (!job || job.status === "done" || job.status === "error") continue;
    // Passou do limite (ou já foi recomeçado uma vez): cancela e devolve o saldo.
    if (job.resumed || Date.now() - new Date(job.createdAt).getTime() > JOB_TIMEOUT_MIN * 60_000) {
      console.log(`[job ${id}] parado por reinício do servidor: cancelado e devolvido`);
      await failJob(id, "A geração foi interrompida e cancelada.");
      continue;
    }
    const atCaptions = Boolean(job.autoCaptions) && /Ouvindo a fala/.test(job.message || "");
    job.resumed = true;
    if (atCaptions) job.autoCaptions = false;
    job.status = "queued";
    job.message = atCaptions ? "Recomeçando sem a legenda automática…" : "Recomeçando…";
    job.variations = [];
    await saveJob(job);
    console.log(`[job ${id}] recomeçado depois de reinício do servidor${atCaptions ? " (sem legenda automática)" : ""}`);
    startJob(id);
  }
}

// Regra do Andre (22/11): lote que passar de 10 minutos é cancelado e o saldo volta para o cliente.
export const JOB_TIMEOUT_MIN = Number(process.env.JOB_TIMEOUT_MIN) || 10;
const cancelled = new Set<string>();
class Cancelled extends Error {}
function checkCancelled(id: string) {
  if (cancelled.has(id)) throw new Cancelled("cancelado");
}

// Falha de geração vira um relato automático em "Relatos" no /admin (tabela bug_reports), com o erro
// do FFmpeg/whisper e as opções do lote, para dar para achar a causa sem os registros do servidor.
async function reportJobError(job: Job, stage: string, err: unknown) {
  if (!supabaseConfigured()) return;
  const msg = String((err as Error)?.message || err).slice(-3500);
  const opts = { plano: job.plan, videos: job.count, legenda: Boolean(job.autoCaptions), corte: Boolean(job.trimSilence), transicao: Boolean(job.transition), textos: job.captions !== false, musica: job.music || null, duracao: job.durationMode || "auto", clipes: job.blocks };
  await supabaseAdmin()
    .from("bug_reports")
    .insert({
      summary: `[automático] Falha na geração: ${stage}`.slice(0, 200),
      details: `${msg}\n\nOpções: ${JSON.stringify(opts)}`.slice(0, 4000),
      page: `/tarefa/${job.id}`,
      user_id: job.ownerId ?? null,
      transcript: [],
      browser: { automatico: true, job: job.id },
    })
    .then(({ error }) => error && console.error("[relato automático]", error.message));
}

// Marca o lote como erro e devolve tudo: saldo descontado, cota VIP do mês e teste grátis.
async function failJob(id: string, message: string) {
  const job = await loadJob(id);
  if (!job) return;
  await reportJobError(job, "lote inteiro", message).catch(() => {});
  job.status = "error";
  job.message = message;
  const back = await refundFailed(job, job.count);
  if (back > 0) job.message += ` Devolvemos ${back} vídeo${back === 1 ? "" : "s"} ao seu saldo.`;
  if (job.vipLimit && job.ownerId) await refundVipQuota(job.ownerId, id, job.vipLimit).catch(() => {});
  if (job.trialKeys?.length) {
    await releaseTrial(job.trialKeys).catch(() => {});
    if (job.plan === "free") job.message += " Seu teste grátis foi liberado de novo.";
  }
  await saveJob(job);
}

export function startJob(id: string) {
  if (running.has(id)) return;
  running.add(id);
  const timer = setTimeout(async () => {
    if (!running.has(id)) return;
    cancelled.add(id);
    console.error(`[job ${id}] passou de ${JOB_TIMEOUT_MIN} min: cancelado`);
    for (const p of children.get(jobDir(id)) ?? []) p.kill("SIGKILL");
    await failJob(id, `A geração passou de ${JOB_TIMEOUT_MIN} minutos e foi cancelada.`).catch((e) => console.error(`[job ${id}]`, e));
  }, JOB_TIMEOUT_MIN * 60_000);
  timer.unref?.();
  processJob(id)
    .catch(async (err) => {
      if (cancelled.has(id)) return; // já foi cancelado e devolvido pelo limite de tempo
      console.error(`[job ${id}]`, err);
      await failJob(id, String(err?.message || err));
    })
    .finally(() => {
      clearTimeout(timer);
      running.delete(id);
      cancelled.delete(id);
      children.delete(jobDir(id));
    });
}

async function processJob(id: string) {
  const job = await loadJob(id);
  if (!job) throw new Error("tarefa não encontrada");
  // Nunca grava por cima de um lote já cancelado pelo limite de tempo.
  const saveJobChecked = async (j: Job) => {
    checkCancelled(id);
    await saveJob(j);
  };
  const dir = jobDir(id);
  await fs.mkdir(path.join(dir, "outputs"), { recursive: true });
  await fs.copyFile(FONT_SRC, path.join(dir, "font.otf"));

  const probeAll = async (files: string[]) => {
    const out: ClipInfo[] = [];
    for (const f of files) {
      const c = await probe(path.join(dir, "inputs", f));
      if (c.duration < 0.5) throw new Error(`O clipe ${f} é curto demais.`);
      out.push(c);
    }
    return out;
  };
  const blocks = {
    hooks: await probeAll(job.blocks.hooks),
    bodies: await probeAll(job.blocks.bodies),
    ctas: await probeAll(job.blocks.ctas),
  };
  // Recursos VIP só nos primeiros job.vipLimit vídeos (cota do assinante); sem limite, em todos.
  const vipFor = (i: number) => job.vipLimit === undefined || i < job.vipLimit;
  // Recursos liberados por cupom (job.vipKeep) valem em todos, mesmo fora da cota.
  const keep = (f: NonNullable<Job["vipKeep"]>[number], i: number) => vipFor(i) || Boolean(job.vipKeep?.includes(f));
  // Cópia sem o corte de silêncio, para os vídeos fora da cota VIP.
  const plain = { hooks: blocks.hooks.map((c) => ({ ...c })), bodies: blocks.bodies.map((c) => ({ ...c })), ctas: blocks.ctas.map((c) => ({ ...c })) };
  // Legenda automática (VIP): ouve a fala de cada clipe uma vez, antes do corte do silêncio.
  let speech: Map<string, Word[]> | null = null;
  // Clipes cuja fala não foi ouvida (erro, tempo esgotado ou servidor sem whisper).
  const missedClips = new Set<string>();
  if (job.autoCaptions) {
    if (await whisperAvailable()) {
      job.message = "Ouvindo a fala dos vídeos para a legenda…";
      await saveJobChecked(job);
      speech = new Map();
      const all = [...blocks.hooks, ...blocks.bodies, ...blocks.ctas];
      // Teto para a etapa inteira: passou disso, os clipes que faltam ficam sem legenda e o lote segue.
      const deadline = Date.now() + (Number(process.env.WHISPER_BUDGET_SEC) || 360) * 1000;
      for (const [k, c] of all.entries()) {
        checkCancelled(id);
        if (Date.now() > deadline) {
          missedClips.add(c.file);
          speech.set(c.file, []);
          continue;
        }
        job.message = `Ouvindo a fala dos vídeos para a legenda (${k + 1} de ${all.length})…`;
        await saveJobChecked(job);
        const t0 = Date.now();
        const words = await transcribeClip(c.file, c.hasAudio).catch((e) => {
          console.error(`[legenda] ${path.basename(c.file)}:`, e);
          void reportJobError(job, `legenda ${path.basename(c.file)}`, e).catch(() => {});
          missedClips.add(c.file);
          return [] as Word[];
        });
        console.log(`[legenda] ${path.basename(c.file)}: ${words.length} palavras em ${((Date.now() - t0) / 1000).toFixed(1)} s`);
        speech.set(c.file, words);
      }
    } else {
      console.warn("[legenda] servidor sem whisper; vídeos saem sem a legenda automática");
      void reportJobError(job, "legenda", "servidor sem whisper (modelo não encontrado)").catch(() => {});
      for (const c of [...blocks.hooks, ...blocks.bodies, ...blocks.ctas]) missedClips.add(c.file);
    }
  }
  if (job.trimSilence) {
    job.message = "Cortando as partes sem som…";
    await saveJobChecked(job);
    const infos: string[] = [];
    let cutAny = false;
    for (const c of [...blocks.hooks, ...blocks.bodies, ...blocks.ctas]) {
      const r = await soundBounds(c).catch((e) => ({ keep: null, info: `${path.basename(c.file)}: erro ${String(e?.message || e)}` }));
      infos.push(r.info);
      if (!r.keep) continue;
      cutAny = true;
      c.offset = r.keep[0][0];
      c.keep = r.keep;
      c.duration = Math.round(r.keep.reduce((t, [a, b]) => t + b - a, 0) * 100) / 100;
    }
    console.log(`[job ${id}] corte sem som:\n  ${infos.join("\n  ")}`);
    job.trimInfo = infos;
    // Pediu o corte e nada foi cortado: vira relato no Admin com o motivo de cada clipe.
    if (!cutAny) void reportJobError(job, "corte sem som não cortou nada", infos.join("\n")).catch(() => {});
  }
  // Sempre entrega job.count vídeos. Se houver menos combinações que isso, elas se repetem
  // com outro texto de gancho, outra legenda e pequenas mudanças visuais.
  // O lote pago entrega 25 + 2 de bônus (27): com 3 × 3 × 3, todas as combinações sem repetir.
  // O teste grátis entrega só as 2 primeiras.
  const unique = allCombos(blocks.hooks.length, blocks.bodies.length, blocks.ctas.length, "corte25");
  const combos = Array.from({ length: job.count }, (_, i) => unique[i % unique.length]);

  job.status = "writing";
  job.message = "Criando hooks e legendas…";
  await saveJobChecked(job);
  checkCancelled(id);
  const { items, source } = await generateCopy(job.productGiven === false ? "" : job.product, job.details, combos.length);

  const maxDur = job.durationMode && job.durationMode !== "auto" ? Number(job.durationMode) : null;
  const recipes = combos.map((c, i) => buildRecipe(keep("silencio", i) ? blocks : plain, c, id, i, maxDur, Boolean(job.transition) && keep("transicao", i)));
  job.copySource = source;
  job.variations = combos.map((c, i) => ({
    index: i,
    file: `video_${String(i + 1).padStart(2, "0")}.mp4`,
    ...items[i],
    recipe: describeCombo(c),
    durationSec: recipes[i].total,
    status: "pending",
    // Selo VIP: vídeos da cota do assinante e os 2 do teste grátis (que saem com tudo do VIP liberado).
    ...(job.plan === "free" || (job.vipLimit !== undefined && i < job.vipLimit) ? { vip: true } : {}),
  }));
  job.status = "rendering";
  job.message = "Montando os vídeos…";
  await saveJobChecked(job);

  const music = job.music ? path.join(dir, "inputs", job.music) : undefined;
  let cursor = 0;
  const update = async (i: number, patch: Partial<Variation>) => {
    const fresh = (await loadJob(id))!;
    Object.assign(job.variations[i], patch);
    fresh.variations = job.variations;
    await saveJob(fresh);
  };
  // Salva o progresso em série para não sobrescrever o job.json em paralelo.
  let chain = Promise.resolve();
  const queueUpdate = (i: number, patch: Partial<Variation>) => (chain = chain.then(() => update(i, patch)));

  const worker = async () => {
    while (cursor < job.variations.length && !cancelled.has(id)) {
      const i = cursor++;
      const v = job.variations[i];
      await queueUpdate(i, { status: "rendering" });
      try {
        await renderVariation(
          { ...job, captions: keep("textos", i) && job.captions, autoCaptions: keep("legenda", i) && job.autoCaptions },
          dir,
          v,
          recipes[i],
          keep("musica", i) ? music : undefined,
          keep("legenda", i) ? speech : null,
        );
        await queueUpdate(i, { status: "done" });
      } catch (err) {
        // Falhou com a transição suave: refaz na hora com corte seco (o vídeo sai e o crédito dele volta).
        if (recipes[i].fade > 0 && !cancelled.has(id)) {
          console.error(`[job ${id}] vídeo ${i + 1} falhou com transição, refazendo sem:`, err);
          await reportJobError(job, `vídeo ${i + 1} com transição (refeito sem)`, err).catch(() => {});
          const f = recipes[i].fade;
          recipes[i] = { ...recipes[i], fade: 0, total: Math.round((recipes[i].total + 2 * f) * 10) / 10 };
          try {
            await renderVariation(
              { ...job, captions: keep("textos", i) && job.captions, autoCaptions: keep("legenda", i) && job.autoCaptions },
              dir,
              v,
              recipes[i],
              keep("musica", i) ? music : undefined,
              keep("legenda", i) ? speech : null,
            );
            await queueUpdate(i, { status: "done", noTransition: true, durationSec: recipes[i].total });
            continue;
          } catch (err2) {
            err = err2;
          }
        }
        // FFmpeg morto pelo sistema (código null, geralmente falta de memória com vários vídeos ao mesmo tempo):
        // tenta o mesmo vídeo mais uma vez antes de dar como falho (caso do vídeo 19 em 17/12).
        if (/código null/.test(String((err as Error)?.message)) && !cancelled.has(id)) {
          console.error(`[job ${id}] vídeo ${i + 1} interrompido pelo sistema, tentando de novo:`, err);
          await new Promise((r) => setTimeout(r, 3000));
          try {
            await renderVariation(
              { ...job, captions: keep("textos", i) && job.captions, autoCaptions: keep("legenda", i) && job.autoCaptions },
              dir,
              v,
              recipes[i],
              keep("musica", i) ? music : undefined,
              keep("legenda", i) ? speech : null,
            );
            await queueUpdate(i, { status: "done" });
            continue;
          } catch (err2) {
            err = err2;
          }
        }
        // Falhou com a legenda automática: refaz na hora sem ela (o vídeo sai e o crédito dele volta).
        if (keep("legenda", i) && job.autoCaptions && speech && !cancelled.has(id)) {
          console.error(`[job ${id}] vídeo ${i + 1} falhou com legenda, refazendo sem:`, err);
          await reportJobError(job, `vídeo ${i + 1} com legenda (refeito sem)`, err).catch(() => {});
          try {
            await renderVariation(
              { ...job, captions: keep("textos", i) && job.captions, autoCaptions: false },
              dir,
              v,
              recipes[i],
              keep("musica", i) ? music : undefined,
              null,
            );
            await queueUpdate(i, { status: "done", noCaption: true });
            continue;
          } catch (err2) {
            err = err2;
          }
        }
        console.error(`[job ${id}] vídeo ${i + 1}:`, err);
        await reportJobError(job, `vídeo ${i + 1}`, err).catch(() => {});
        await queueUpdate(i, { status: "error", error: String((err as Error).message).slice(0, 500) });
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await chain;
  checkCancelled(id);

  const final = (await loadJob(id))!;
  const ok = final.variations.filter((v) => v.status === "done").length;
  final.status = ok > 0 ? "done" : "error";
  final.message = ok === final.variations.length ? "Pronto!" : `${ok} de ${final.variations.length} vídeos gerados.`;
  // Regra do Andre (22/11): vídeo que pediu legenda automática e saiu sem ela (em algum trecho) não fez o
  // prometido. Ele é entregue mesmo assim, mas conta como falho para devolver o saldo e a cota VIP do mês.
  const noCaption = job.autoCaptions
    ? final.variations.filter((v, i) => {
        if (v.status !== "done" || !keep("legenda", i)) return false;
        if (v.noCaption) return true;
        const c = combos[i];
        return [blocks.hooks[c.hook], blocks.bodies[c.body], blocks.ctas[c.cta]].some((clip) => missedClips.has(clip.file));
      })
    : [];
  for (const v of noCaption) v.noCaption = true;
  if (noCaption.length)
    final.message += ` ${noCaption.length === 1 ? "1 vídeo saiu" : `${noCaption.length} vídeos saíram`} sem a legenda automática.`;
  const noTransition = final.variations.filter((v) => v.status === "done" && v.noTransition && !v.noCaption);
  if (noTransition.length)
    final.message += ` ${noTransition.length === 1 ? "1 vídeo saiu" : `${noTransition.length} vídeos saíram`} sem a transição suave.`;
  // Vídeo pago que falhou ou saiu sem a legenda: devolve ao saldo (até o total descontado).
  const back = await refundFailed(final, final.variations.length - ok + noCaption.length + noTransition.length);
  if (back > 0) final.message += ` Devolvemos ${back} vídeo${back === 1 ? "" : "s"} ao seu saldo.`;
  // Cota VIP do assinante: devolve os vídeos da cota que falharam ou ficaram sem legenda.
  if (final.vipLimit && final.ownerId) {
    const lost = final.variations.filter((v, i) => i < final.vipLimit! && (v.status !== "done" || v.noCaption || v.noTransition)).length;
    if (lost > 0) {
      await refundVipQuota(final.ownerId, id, lost).catch((e) => console.error(`[job ${id}] cota VIP:`, e));
      final.message += ` ${lost === 1 ? "1 vídeo VIP voltou" : `${lost} vídeos VIP voltaram`} para a sua cota do mês.`;
    }
  }
  await saveJob(final);
  // Teste grátis sem nenhum vídeo pronto: devolve o teste para a pessoa tentar de novo.
  if (ok === 0 && final.trialKeys?.length) await releaseTrial(final.trialKeys).catch(() => {});
}
