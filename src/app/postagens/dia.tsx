"use client";

import { useState } from "react";
import type { Post } from "@/lib/agenda";
import { hora, nomeDia } from "@/lib/agenda-plan";

type P = Omit<Post, "at"> & { at: Date };
const videoUrl = (id: string) => `/api/agenda/${id}/video`;
const LOTE = 10; // vídeos por vez no "compartilhar" do celular

function podeCompartilhar() {
  try {
    return window.matchMedia("(pointer: coarse)").matches && navigator.canShare({ files: [new File([""], "t.mp4", { type: "video/mp4" })] });
  } catch {
    return false;
  }
}
const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").slice(0, 24).replace(/^-|-$/g, "") || "video";
const nome = (p: P) => `${hora(p.at).replace(":", "h")}_${slug(p.product)}_${p.id.slice(0, 4)}.mp4`;
const baixarArquivo = async (p: P) => {
  const r = await fetch(videoUrl(p.id));
  if (!r.ok) throw new Error("vídeo");
  return new File([await r.blob()], nome(p), { type: "video/mp4" });
};

export default function DiaPostagens({ posts, onChange }: { posts: P[]; onChange: () => void }) {
  const [agora] = useState(() => Date.now());
  const pendentes = posts.filter((p) => !p.postedAt);
  return (
    <div className="rounded-xl bg-surface ring-1 ring-foreground/10">
      <div className="flex items-center justify-between gap-2 px-3 pt-2.5">
        <p className="text-sm font-black">{nomeDia(posts[0].at)}</p>
        <EnviarDia posts={pendentes} />
      </div>
      <ul className="mt-1 divide-y divide-foreground/10">
        {posts.map((p) => (
          <Linha key={`${p.id}-${p.at.getTime()}-${p.postedAt || ""}`} p={p} atrasado={!p.postedAt && p.at.getTime() < agora} onChange={onChange} />
        ))}
      </ul>
    </div>
  );
}

// Manda os vídeos do dia direto pelo celular (WhatsApp do Muse, galeria...), com a lista de horários copiada.
function EnviarDia({ posts }: { posts: P[] }) {
  const [busy, setBusy] = useState("");
  const [pronto, setPronto] = useState<{ inicio: number; files: File[] } | null>(null);
  const [aviso, setAviso] = useState("");
  if (!posts.length) return null;

  const texto = (parte: P[]) =>
    `Programe estes vídeos no meu TikTok, com o link do produto do TikTok Shop:\n\n${parte
      .map((p, i) => `${i + 1}) ${nome(p)}\n${p.at.toLocaleDateString("pt-BR")} às ${hora(p.at)}\nProduto: ${p.product}${p.link ? ` ${p.link}` : ""}\nLegenda: ${p.caption}`)
      .join("\n\n")}`;

  async function preparar(inicio: number) {
    const files: File[] = [];
    try {
      const parte = posts.slice(inicio, inicio + LOTE);
      await navigator.clipboard?.writeText(texto(parte)).catch(() => {});
      for (let i = 0; i < parte.length; i++) {
        setBusy(`Preparando ${inicio + i + 1} de ${posts.length}…`);
        files.push(await baixarArquivo(parte[i]));
      }
      setPronto({ inicio, files });
      setAviso("");
    } catch {
      setAviso("Falhou");
    } finally {
      setBusy("");
    }
  }
  async function clicar() {
    if (!podeCompartilhar()) return setAviso("Abra no celular");
    if (!pronto) return preparar(0);
    try {
      await navigator.share({ files: pronto.files });
    } catch {
      return; // cancelou: continua pronto
    }
    const prox = pronto.inicio + pronto.files.length;
    setPronto(null);
    setAviso("Agora cole a lista de horários na conversa");
    if (prox < posts.length) await preparar(prox);
  }
  return (
    <span className="flex items-center gap-2 text-right text-[11px]">
      {aviso && <span className="text-foreground/60">{aviso}</span>}
      <button
        type="button"
        disabled={!!busy}
        onClick={clicar}
        className={`shrink-0 rounded-lg px-2.5 py-1.5 font-bold ${pronto ? "bg-accent text-white" : "bg-foreground/10"}`}
      >
        {busy || (pronto ? `Enviar ${pronto.files.length} agora` : "📤 Enviar vídeos do dia")}
      </button>
    </span>
  );
}

function Linha({ p, atrasado, onChange }: { p: P; atrasado: boolean; onChange: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState("");
  const [excluir, setExcluir] = useState(false);
  const [quando, setQuando] = useState(() => new Date(p.at.getTime() - p.at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16));

  async function chamar(method: "PATCH" | "DELETE", body?: object) {
    setErro("");
    try {
      const r = await fetch(`/api/agenda/${p.id}`, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
      if (!r.ok) return setErro((await r.json().catch(() => ({}))).error || "Não deu certo. Tente de novo.");
      onChange();
    } catch {
      setErro("Sem conexão. Tente de novo.");
    }
  }

  return (
    <li className="px-3 py-2">
      <button type="button" onClick={() => setAberto((x) => !x)} aria-expanded={aberto} className="flex w-full items-center gap-2 text-left text-sm">
        <b className={`tabular-nums ${p.postedAt ? "text-foreground/40" : ""}`}>{hora(p.at)}</b>
        <span className="min-w-0 flex-1">
          <span className={`block truncate font-semibold ${p.postedAt ? "text-foreground/40" : ""}`}>{p.product}</span>
          <span className="block truncate text-[11px] text-foreground/55">{p.hook}</span>
        </span>
        {p.postedAt ? (
          <span className="shrink-0 text-xs font-bold text-brand-ink">✓ Postado</span>
        ) : (
          <span className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold ${atrasado ? "bg-amber-200 text-amber-900" : "bg-brand text-on-brand"}`}>
            {aberto ? "Fechar" : atrasado ? "Passou da hora" : "Postar"}
          </span>
        )}
      </button>
      {aberto && (
        <div className="mt-2 grid gap-2 sm:grid-cols-[9rem_1fr]">
          <video src={videoUrl(p.id)} controls playsInline preload="metadata" className="mx-auto aspect-[9/16] w-36 rounded-lg bg-black object-cover" />
          <div className="grid content-start gap-2 text-xs">
            <p className="rounded-lg bg-foreground/5 p-2">{p.caption}</p>
            {p.link && <p className="truncate">Produto: <b>{p.link}</b></p>}
            {!p.postedAt && <PostarAgora p={p} />}
            <div className="flex flex-wrap items-center gap-2">
              {p.postedAt ? (
                <button type="button" onClick={() => chamar("PATCH", { posted: false })} className="rounded-lg bg-foreground/10 px-3 py-2 font-bold">Não postei ainda</button>
              ) : (
                <button type="button" onClick={() => chamar("PATCH", { posted: true })} className="rounded-lg bg-foreground/10 px-3 py-2 font-bold">✓ Já postei</button>
              )}
              {excluir ? (
                <button type="button" onClick={() => chamar("DELETE")} className="rounded-lg bg-red-600 px-3 py-2 font-bold text-white">Tirar da programação?</button>
              ) : (
                <button type="button" onClick={() => setExcluir(true)} className="px-1 py-2 text-foreground/60 underline">Tirar</button>
              )}
            </div>
            {!p.postedAt && (
              <div className="flex items-center gap-2">
                <input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} aria-label="Dia e hora da postagem" className="min-w-0 flex-1 rounded-lg border border-foreground/15 bg-field px-2 py-1.5" />
                <button type="button" disabled={!quando} onClick={() => chamar("PATCH", { at: new Date(quando).toISOString() })} className="shrink-0 rounded-lg bg-foreground/10 px-3 py-2 font-bold">Mudar</button>
              </div>
            )}
            {erro && <p className="text-red-700">{erro}</p>}
          </div>
        </div>
      )}
    </li>
  );
}

// Celular: copia a legenda, prepara o vídeo e abre o "compartilhar" (TikTok). Computador: baixa o vídeo.
function PostarAgora({ p }: { p: P }) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function clicar() {
    if (file) {
      try {
        await navigator.share({ files: [file] });
        setMsg("No TikTok: cole a legenda e toque em Adicionar link > Produto. Depois volte e marque Já postei.");
      } catch {}
      return;
    }
    const copiou = await navigator.clipboard?.writeText(p.caption).then(() => true, () => false);
    if (!podeCompartilhar()) {
      const a = document.createElement("a");
      a.href = `${videoUrl(p.id)}?download=1`;
      a.download = nome(p);
      a.click();
      return setMsg(`${copiou ? "Legenda copiada e vídeo" : "Vídeo"} baixado. Suba no TikTok e coloque o link do produto.`);
    }
    setBusy(true);
    try {
      setFile(await baixarArquivo(p));
      setMsg(copiou ? "Legenda copiada. Toque de novo e escolha o TikTok." : "Toque de novo e escolha o TikTok.");
    } catch {
      setMsg("Não deu para preparar o vídeo. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <button type="button" disabled={busy} onClick={clicar} className={`w-full rounded-lg px-3 py-2.5 text-sm font-black ${file ? "bg-accent text-white" : "bg-brand text-on-brand hover:bg-brand-dark"}`}>
        {busy ? "Preparando…" : file ? "Abrir no TikTok" : "Copiar legenda e postar"}
      </button>
      {msg && <p className="mt-1 text-[11px] font-semibold">{msg}</p>}
    </div>
  );
}
