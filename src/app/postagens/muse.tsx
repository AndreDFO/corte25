"use client";

import { useState } from "react";

const mensagem = (url: string) =>
  `Programe a postagem dos meus vídeos no meu TikTok. A lista está neste link, com o dia, a hora (de Brasília), a legenda, o produto e o arquivo de cada vídeo:

${url}

Para cada vídeo da lista: baixe o arquivo, use a legenda, coloque o link do produto do TikTok Shop e programe para o dia e a hora marcados. Me mostre o primeiro pronto antes de programar os outros, e me avise se algum não der certo.`;

// Manda a programação para o Muse (agente da Meta) da pessoa, pelo WhatsApp: uma mensagem com o link secreto da lista.
export default function MuseBox() {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [aviso, setAviso] = useState("");

  async function link(novo = false) {
    setBusy(true);
    setAviso("");
    try {
      const r = await fetch("/api/agenda/muse", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ novo }) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error);
      setUrl(b.url);
      if (novo) setAviso("Link trocado. O antigo não abre mais.");
    } catch {
      setAviso("Não deu para criar o link. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-accent/40 bg-accent/10 p-3">
      <p className="text-sm font-black">🤖 Usa o Muse? Mande a programação para ele</p>
      <p className="mt-0.5 text-xs text-foreground/70">
        Vai uma mensagem no WhatsApp com os vídeos, as legendas e os horários. O Muse precisa ter acesso ao seu TikTok.
      </p>
      {!url ? (
        <button type="button" disabled={busy} onClick={() => link()} className="mt-2 rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white hover:bg-accent-dark disabled:opacity-60">
          {busy ? "Preparando…" : "Preparar mensagem para o Muse"}
        </button>
      ) : (
        <>
          <div className="mt-2 flex flex-wrap gap-2">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(mensagem(url))}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white hover:bg-accent-dark"
            >
              Abrir o WhatsApp e escolher o Muse
            </a>
            <button
              type="button"
              onClick={() => navigator.clipboard.writeText(mensagem(url)).then(() => setAviso("Mensagem copiada."), () => setAviso("Não deu para copiar."))}
              className="rounded-lg bg-foreground/10 px-3 py-2 text-sm font-bold"
            >
              Copiar mensagem
            </button>
          </div>
          <p className="mt-2 text-[11px] text-foreground/60">
            Quem tiver esse link vê e baixa seus vídeos programados: mande só para o seu Muse.{" "}
            <button type="button" disabled={busy} onClick={() => link(true)} className="underline">Trocar o link</button>
          </p>
        </>
      )}
      {aviso && <p className="mt-1.5 text-xs font-semibold">{aviso}</p>}
    </div>
  );
}
