"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { marcarFunil } from "@/lib/funil-client";

// Gera na hora um lote de exemplo com 9 clipes de uma chaleira (/api/demo), sem a pessoa gravar nada.
export default function DemoButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function go() {
    setBusy(true);
    setError("");
    marcarFunil("demo_clicou");
    try {
      const r = await fetch("/api/demo", { method: "POST" });
      const j = (await r.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!r.ok || !j.id) throw new Error(j.error || "Não deu para começar o exemplo agora.");
      router.push(`/tarefa/${j.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-1 text-center">
      <button
        type="button"
        onClick={go}
        disabled={busy}
        className="mx-auto rounded-xl border-2 border-accent bg-white px-5 py-2.5 text-base font-black text-accent-ink shadow-sm hover:bg-accent/10 disabled:opacity-60"
      >
        {busy ? "Começando…" : "▶️ Ver funcionando agora, sem gravar nada"}
      </button>
      <p className="text-xs text-foreground/55">O Corte25 edita na sua frente 9 clipes de exemplo de uma chaleira. Leva cerca de 1 minuto.</p>
      {error && <p className="text-sm font-bold text-red-600">{error}</p>}
    </div>
  );
}
