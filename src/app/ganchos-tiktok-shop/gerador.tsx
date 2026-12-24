"use client";
import { useState } from "react";
import Link from "next/link";
import { marcarFunil } from "@/lib/funil-client";
import type { CopyItem } from "@/lib/copy";
import DemoButton from "../comecar/demo-button";

export default function Gerador() {
  const [produto, setProduto] = useState("");
  const [detalhes, setDetalhes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [items, setItems] = useState<CopyItem[]>([]);
  const [copiado, setCopiado] = useState(-1);

  async function gerar(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    marcarFunil("ganchos_gerou");
    try {
      const r = await fetch("/api/ganchos", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ produto, detalhes }),
      });
      const j = (await r.json().catch(() => ({}))) as { items?: CopyItem[]; error?: string };
      if (!r.ok || !j.items) throw new Error(j.error || "Não deu certo agora. Tente de novo.");
      setItems(j.items);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function copiar(i: number) {
    const it = items[i];
    navigator.clipboard?.writeText(`${it.hook}\n\n${it.caption}\n${it.hashtags.map((h) => `#${h}`).join(" ")}`).catch(() => {});
    setCopiado(i);
  }

  return (
    <div className="grid gap-4">
      <form onSubmit={gerar} className="grid gap-2 rounded-2xl border border-foreground/10 bg-surface p-4 shadow-sm">
        <input
          value={produto}
          onChange={(e) => setProduto(e.target.value)}
          placeholder="Produto (ex.: chaleira elétrica de inox)"
          aria-label="Produto"
          required
          minLength={3}
          maxLength={80}
          className="rounded-lg border border-foreground/20 bg-field px-3 py-2.5"
        />
        <input
          value={detalhes}
          onChange={(e) => setDetalhes(e.target.value)}
          placeholder="Detalhes (opcional): o que ele tem de bom, preço, oferta"
          aria-label="Detalhes"
          maxLength={300}
          className="rounded-lg border border-foreground/20 bg-field px-3 py-2.5"
        />
        <button disabled={busy} className="rounded-xl bg-accent py-3 text-lg font-black text-white hover:bg-accent-dark disabled:opacity-60">
          {busy ? "Criando seus ganchos…" : "Gerar 9 ganchos grátis"}
        </button>
        {error && <p className="text-sm font-bold text-red-600">{error}</p>}
      </form>

      {items.length > 0 && (
        <>
          <ol className="grid gap-2">
            {items.map((it, i) => (
              <li key={i} className="grid gap-1 rounded-xl border border-foreground/10 bg-surface p-3">
                <p className="text-base font-black">
                  {i + 1}. {it.hook}
                </p>
                <p className="text-sm text-foreground/75">{it.caption}</p>
                <p className="text-xs text-foreground/55">
                  Chamada final: <b>{it.cta}</b> · {it.hashtags.map((h) => `#${h}`).join(" ")}
                </p>
                <button type="button" onClick={() => copiar(i)} className="justify-self-start text-xs font-bold text-accent-ink underline">
                  {copiado === i ? "Copiado ✓" : "Copiar gancho e legenda"}
                </button>
              </li>
            ))}
          </ol>
          <div className="grid gap-2 rounded-2xl border-2 border-accent bg-accent/10 p-4 text-center">
            <p className="text-lg font-black">Agora transforme esses ganchos em vídeos prontos</p>
            <p className="text-sm text-foreground/75">
              Grave 3 clipes curtos de começo, 3 mostrando o produto e 3 de chamada. O Corte25 corta, põe legenda, texto na tela e música, e
              entrega até 25 vídeos diferentes. Teste grátis, sem cartão.
            </p>
            <Link
              href="/#gerar"
              onClick={() => marcarFunil("ganchos_quer_testar")}
              className="mx-auto rounded-xl bg-accent px-6 py-3 font-black text-white hover:bg-accent-dark"
            >
              Fazer o teste grátis
            </Link>
            <DemoButton />
          </div>
        </>
      )}
    </div>
  );
}
