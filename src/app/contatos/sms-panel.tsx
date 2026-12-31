"use client";

import { useState } from "react";

// Envio do SMS com o cupom, em nome do Corte25 (não usa o WhatsApp de ninguém).
export default function SmsPanel({ text, pending, sent, ready }: { text: string; pending: number; sent: number; ready: boolean }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [teste, setTeste] = useState("");
  const [left, setLeft] = useState(pending);

  async function send(t?: string) {
    if (!t && !window.confirm(`Mandar o SMS para ${left} contato${left === 1 ? "" : "s"}? Cada SMS gasta créditos de SMS do Brevo.`)) return;
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/admin/sms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(t ? { teste: t } : {}) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, t: j.error || "Não deu certo." });
    if (!t) setLeft((l) => Math.max(0, l - j.ok));
    const cred = typeof j.credits === "number" ? ` Sobram ${j.credits} créditos de SMS.` : "";
    setMsg({
      ok: j.errors.length === 0,
      t: `${j.ok} de ${j.tried} SMS enviado${j.tried === 1 ? "" : "s"}.${cred}${j.errors.length ? ` Erro: ${j.errors[0]}` : ""}`,
    });
  }

  return (
    <section className="grid gap-2 rounded-2xl bg-surface p-4 ring-1 ring-foreground/10">
      <h2 className="text-lg font-black">📩 SMS com o cupom (em nome do Corte25)</h2>
      <p className="rounded-lg bg-foreground/5 px-3 py-2 text-sm">{text}</p>
      <p className="text-xs text-foreground/60">
        {sent} já receberam · {left} ainda não. Cada número recebe uma vez só. As respostas não vão para o seu WhatsApp. Horário: seg-sex 8h-20h, sáb 8h-14h.
      </p>
      {!ready && <p className="text-sm font-semibold text-brand-ink">Falta a BREVO_API_KEY no Railway.</p>}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto]">
        <input value={teste} onChange={(e) => setTeste(e.target.value)} inputMode="tel" placeholder="Celular para teste (opcional)" className="min-w-0 rounded-lg border border-foreground/15 bg-field px-3 py-2 text-sm" />
        <button type="button" disabled={busy || !teste} onClick={() => send(teste)} className="rounded-xl border border-foreground/15 px-4 py-2 text-sm font-bold disabled:opacity-50">
          Mandar teste
        </button>
        <button type="button" disabled={busy || !ready || left === 0} onClick={() => send()} className="rounded-xl bg-accent px-4 py-2 text-sm font-black text-white hover:bg-accent-dark disabled:opacity-50">
          {busy ? "Enviando…" : `Mandar para ${left}`}
        </button>
      </div>
      {msg && <p className={`text-sm font-semibold ${msg.ok ? "" : "text-brand-ink"}`}>{msg.t}</p>}
    </section>
  );
}
