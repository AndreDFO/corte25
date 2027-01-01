"use client";

import { useState } from "react";

export type SmsContact = { n: string; phone: string; info: string; sent: boolean };

// Envio do SMS com o cupom, em nome do Corte25 (não usa o WhatsApp de ninguém).
// Lista com caixinhas: o Andre marca para quem mandar (pedido de 01/01/2027).
export default function SmsPanel({ text, contacts, ready }: { text: string; contacts: SmsContact[]; ready: boolean }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [teste, setTeste] = useState("");
  const [sent, setSent] = useState(() => new Set(contacts.filter((c) => c.sent).map((c) => c.n)));
  const [picked, setPicked] = useState(() => new Set(contacts.filter((c) => !c.sent).map((c) => c.n)));
  const open = contacts.filter((c) => !sent.has(c.n));
  const chosen = open.filter((c) => picked.has(c.n));
  const allOn = open.length > 0 && chosen.length === open.length;

  function toggle(n: string) {
    setPicked((p) => {
      const x = new Set(p);
      if (x.has(n)) x.delete(n);
      else x.add(n);
      return x;
    });
  }

  async function send(t?: string) {
    if (!t && !window.confirm(`Mandar o SMS para ${chosen.length} contato${chosen.length === 1 ? "" : "s"} marcado${chosen.length === 1 ? "" : "s"}? Cada SMS gasta créditos de SMS do Brevo.`)) return;
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/admin/sms", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(t ? { teste: t } : { numeros: chosen.map((c) => c.n) }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, t: j.error || "Não deu certo." });
    if (!t && Array.isArray(j.sent)) setSent((s) => new Set([...s, ...j.sent]));
    const cred = typeof j.credits === "number" ? ` Sobram ${j.credits} créditos de SMS.` : "";
    setMsg({
      ok: j.errors.length === 0,
      t: `${j.ok} de ${j.tried} SMS enviado${j.tried === 1 ? "" : "s"}.${cred}${j.errors.length ? ` Erro: ${j.errors[0]}` : ""}`,
    });
  }

  return (
    <>
      <section className="grid gap-2 rounded-2xl bg-surface p-4 ring-1 ring-foreground/10">
        <h2 className="text-lg font-black">📩 SMS com o cupom (em nome do Corte25)</h2>
        <p className="rounded-lg bg-foreground/5 px-3 py-2 text-sm">{text}</p>
        <p className="text-xs text-foreground/60">
          {sent.size} já receberam · {chosen.length} marcado{chosen.length === 1 ? "" : "s"} na lista abaixo. Cada número recebe uma vez só. As respostas não vão para o seu WhatsApp. Horário: seg-sex 8h-20h, sáb 8h-14h.
        </p>
        {!ready && <p className="text-sm font-semibold text-brand-ink">Falta a BREVO_API_KEY no Railway.</p>}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto]">
          <input value={teste} onChange={(e) => setTeste(e.target.value)} inputMode="tel" placeholder="Celular para teste (opcional)" className="min-w-0 rounded-lg border border-foreground/15 bg-field px-3 py-2 text-sm" />
          <button type="button" disabled={busy || !teste} onClick={() => send(teste)} className="rounded-xl border border-foreground/15 px-4 py-2 text-sm font-bold disabled:opacity-50">
            Mandar teste
          </button>
          <button type="button" disabled={busy || !ready || chosen.length === 0} onClick={() => send()} className="rounded-xl bg-accent px-4 py-2 text-sm font-black text-white hover:bg-accent-dark disabled:opacity-50">
            {busy ? "Enviando…" : `Mandar para ${chosen.length} marcado${chosen.length === 1 ? "" : "s"}`}
          </button>
        </div>
        {msg && <p className={`text-sm font-semibold ${msg.ok ? "" : "text-brand-ink"}`}>{msg.t}</p>}
      </section>

      {contacts.length > 0 && (
        <ul className="divide-y divide-foreground/10 overflow-hidden rounded-xl bg-surface ring-1 ring-foreground/10">
          {open.length > 0 && (
            <li className="flex items-center gap-2 bg-foreground/5 px-3 py-1.5 text-xs font-bold">
              <input
                type="checkbox"
                checked={allOn}
                onChange={() => setPicked(allOn ? new Set() : new Set(open.map((c) => c.n)))}
                className="size-4 accent-[var(--accent)]"
                aria-label="Marcar todos"
              />
              Marcar todos
            </li>
          )}
          {contacts.map((c) => {
            const done = sent.has(c.n);
            return (
              <li key={c.n}>
                <label className={`flex items-center gap-2 px-3 py-1.5 text-sm ${done ? "opacity-70" : "cursor-pointer"}`}>
                  <input type="checkbox" disabled={done} checked={!done && picked.has(c.n)} onChange={() => toggle(c.n)} className="size-4 shrink-0 accent-[var(--accent)]" />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="font-bold">{c.phone}</span>
                    <span className="block truncate text-[11px] text-foreground/60 sm:ml-2 sm:inline">{c.info}</span>
                  </span>
                  {done && <span className="shrink-0 rounded-full bg-brand/25 px-2 py-0.5 text-[11px] font-bold">SMS enviado ✓</span>}
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
