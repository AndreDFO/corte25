"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import DicasPostagem from "../dicas-postagem";
import type { Job } from "@/lib/jobs";
import type { Post } from "@/lib/agenda";
import { MAX_DAYS, MAX_PER_DAY, MAX_QUEUE, dayKey, hora, nomeDia, passaDoLimite, planPosts, type PlanGroup } from "@/lib/agenda-plan";
import DiaPostagens from "./dia";
import MuseBox from "./muse";

export type Lote = { id: string; product: string; expiresAt: string; videos: { file: string; hook: string; recipe: string }[] };
type Agenda = { logged: boolean; emailOn?: boolean; hasEmail?: boolean; posts: Post[] };
type Draft = { ref: string; product: string; hook: string; at: Date }[];

const gancho = (recipe: string) => recipe.match(/Gancho \d+/)?.[0] || recipe;
const plural = (n: number, s = "vídeo") => `${n} ${s}${n === 1 ? "" : "s"}`;
function porDia<T extends { at: Date }>(list: T[]) {
  const m = new Map<string, T[]>();
  for (const x of [...list].sort((a, b) => a.at.getTime() - b.at.getTime())) m.set(dayKey(x.at), [...(m.get(dayKey(x.at)) || []), x]);
  return [...m.values()];
}

async function carregar(): Promise<{ agenda: Agenda; lotes: Lote[]; soTeste: boolean }> {
  const agenda = (await (await fetch("/api/agenda", { cache: "no-store" })).json()) as Agenda;
  if (!agenda.logged) return { agenda, lotes: [], soTeste: false };
  let ids = "";
  try {
    ids = (JSON.parse(localStorage.getItem("corte25_jobs") || "[]") as { id: string }[]).map((j) => j.id).join(",");
  } catch {}
  const { rows } = (await (await fetch(`/api/conta/videos?ids=${ids}`, { cache: "no-store" })).json()) as {
    rows: { id: string; plan: string; expiresAt: string; done: number }[];
  };
  const full = rows.filter((r) => r.plan === "full" && r.done > 0);
  const usados = new Set(agenda.posts.map((p) => `${p.jobId}/${p.file.replace("_narrado", "")}`));
  const jobs = await Promise.all(
    full.map(async (r) => {
      const res = await fetch(`/api/jobs/${r.id}`, { cache: "no-store" });
      return res.ok ? { job: (await res.json()) as Job, expiresAt: r.expiresAt } : null;
    }),
  );
  const lotes = jobs
    .filter((x) => x !== null && !x.job.demo)
    .map((x) => ({
      id: x!.job.id,
      product: x!.job.product,
      expiresAt: x!.expiresAt,
      videos: x!.job.variations
        .filter((v) => v.status === "done" && !usados.has(`${x!.job.id}/${v.file}`))
        .map((v) => ({ file: v.narrated ? v.file.replace(/\.mp4$/, "_narrado.mp4") : v.file, hook: v.hook, recipe: v.recipe })),
    }))
    .filter((l) => l.videos.length);
  return { agenda, lotes, soTeste: rows.length > 0 && !full.length };
}

export default function Postagens() {
  const [data, setData] = useState<Awaited<ReturnType<typeof carregar>> | null>(null);
  const [erro, setErro] = useState("");
  const [tick, setTick] = useState(0);

  const recarregar = useCallback(() => setTick((n) => n + 1), []);
  useEffect(() => {
    let vivo = true;
    carregar()
      .then((d) => vivo && (setData(d), setErro("")))
      .catch(() => vivo && setErro("Não deu para carregar. Confira a internet e atualize a página."));
    return () => {
      vivo = false;
    };
  }, [tick]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-5 sm:px-5">
      <h1 className="text-xl font-black tracking-tight sm:text-2xl">Programar postagens</h1>
      <p className="mt-0.5 text-sm text-foreground/70">
        Escolha os produtos, quantos vídeos por dia, e o Corte25 mistura tudo em horários variados para os próximos dias.
      </p>
      {erro && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
      {!data ? (
        !erro && <p className="mt-8 text-foreground/50">Carregando…</p>
      ) : !data.agenda.logged ? (
        <Visitante />
      ) : (
        <>
          <Montar key={`${tick}-${data.lotes.length}`} lotes={data.lotes} soTeste={data.soTeste} pendentes={data.agenda.posts.filter((p) => !p.postedAt)} onSaved={recarregar} />
          <Programados agenda={data.agenda} onChange={recarregar} />
        </>
      )}
      <DicasPostagem className="mt-4" />
    </div>
  );
}

function Visitante() {
  return (
    <div className="mt-4 rounded-xl bg-surface p-4 ring-1 ring-foreground/10">
      <ol className="grid gap-1.5 text-sm">
        <li><b>1.</b> Gere os vídeos de cada produto no Corte25.</li>
        <li><b>2.</b> Escolha quantos vídeos de cada produto sair por dia.</li>
        <li><b>3.</b> Poste em 1 toque na hora marcada, ou mande a programação para o seu Muse no WhatsApp.</li>
      </ol>
      <Link href="/entrar?volta=/postagens" className="mt-3 inline-block rounded-xl bg-accent px-5 py-2.5 font-bold text-white hover:bg-accent-dark">
        Entrar e programar
      </Link>
    </div>
  );
}

const campo = "w-full rounded-lg border border-foreground/15 bg-field px-2 py-2 text-sm font-semibold";

function Montar({ lotes, soTeste, pendentes, onSaved }: { lotes: Lote[]; soTeste: boolean; pendentes: Post[]; onSaved: () => void }) {
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set(lotes.map((l) => l.id)));
  const [links, setLinks] = useState<Record<string, string>>({});
  const [porProduto, setPorProduto] = useState(2);
  const [inicio, setInicio] = useState(() => dayKey(new Date()));
  const [das, setDas] = useState("09:00");
  const [ate, setAte] = useState("21:30");
  const [misturar, setMisturar] = useState(true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const escolhidos = lotes.filter((l) => marcados.has(l.id));
  const total = escolhidos.reduce((a, l) => a + l.videos.length, 0);
  const produtos = new Set(escolhidos.map((l) => l.product)).size;
  const porDiaTotal = Math.min(MAX_PER_DAY, produtos * porProduto);
  const info = useMemo(() => {
    const m = new Map<string, { product: string; hook: string }>();
    for (const l of lotes) for (const v of l.videos) m.set(`n:${l.id}:${v.file}`, { product: l.product, hook: v.hook });
    for (const p of pendentes) m.set(`p:${p.id}`, { product: p.product, hook: p.hook });
    return m;
  }, [lotes, pendentes]);

  if (!lotes.length)
    return (
      <div className="mt-4 rounded-xl bg-surface p-4 text-sm ring-1 ring-foreground/10">
        {soTeste ? (
          <>
            <p>Os vídeos do teste grátis saem com marca d&apos;água, então não entram na programação. Gere um lote completo para programar.</p>
            <Link href="/planos" className="mt-3 inline-block rounded-xl bg-accent px-5 py-2.5 font-bold text-white">Ver planos</Link>
          </>
        ) : (
          <>
            <p>{pendentes.length ? "Todos os seus vídeos prontos já estão programados." : "Você ainda não tem vídeos prontos nas últimas 24 horas."} Gere os vídeos de mais um produto e volte aqui.</p>
            <Link href="/#criar" className="mt-3 inline-block rounded-xl bg-accent px-5 py-2.5 font-bold text-white">Gerar vídeos</Link>
          </>
        )}
      </div>
    );

  function montar() {
    setErro("");
    if (!total) return setErro("Escolha pelo menos um produto.");
    if (ate <= das) return setErro("O horário final precisa ser depois do inicial.");
    if (total + pendentes.length > MAX_QUEUE) return setErro(`Dá para deixar até ${MAX_QUEUE} vídeos programados. Desmarque algum produto.`);
    // Lotes do mesmo produto contam como um produto só.
    const grupos = new Map<string, PlanGroup>();
    const por = (key: string, ref: string, recipe: string) => {
      if (!grupos.has(key)) grupos.set(key, { key, videos: [] });
      grupos.get(key)!.videos.push({ ref, hook: gancho(recipe) });
    };
    if (misturar) for (const p of pendentes) por(p.product, `p:${p.id}`, p.recipe);
    for (const l of escolhidos) for (const v of l.videos) por(l.product, `n:${l.id}:${v.file}`, v.recipe);
    const plano = planPosts([...grupos.values()], { start: inicio, from: das, to: ate, perProduct: porProduto });
    const fim = plano.at(-1)?.at;
    if (!fim) return setErro("Não coube nenhum vídeo. Confira o dia e os horários.");
    if (passaDoLimite(fim))
      return setErro(`Assim passaria de ${MAX_DAYS} dias. Aumente os vídeos por dia, comece antes ou desmarque algum produto.`);
    setDraft(plano.map((s) => ({ ref: s.ref, at: s.at, ...info.get(s.ref)! })));
  }

  async function salvar() {
    if (!draft) return;
    setSalvando(true);
    setErro("");
    try {
      const items = [];
      const moves = [];
      for (const d of draft) {
        const [tipo, a, file] = d.ref.split(":");
        if (tipo === "p") moves.push({ id: a, at: d.at.toISOString() });
        else items.push({ jobId: a, file, at: d.at.toISOString(), link: links[a] });
      }
      const r = await fetch("/api/agenda", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items, moves }) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) return setErro(b.error || "Não deu para salvar. Tente de novo.");
      onSaved();
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  const dias = draft ? porDia(draft) : [];
  return (
    <section className="mt-4 grid gap-3 rounded-xl bg-surface p-3 ring-1 ring-foreground/10 sm:p-4">
      <div>
        <p className="text-sm font-black">1. Produtos</p>
        <ul className="mt-1.5 grid gap-1.5">
          {lotes.map((l) => (
            <li key={l.id} className={`rounded-lg border px-2.5 py-2 ${marcados.has(l.id) ? "border-accent/50 bg-accent/5" : "border-foreground/10"}`}>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--accent)]"
                  checked={marcados.has(l.id)}
                  onChange={() => {
                    setDraft(null);
                    setMarcados((s) => {
                      const n = new Set(s);
                      if (!n.delete(l.id)) n.add(l.id);
                      return n;
                    });
                  }}
                />
                <span className="min-w-0 flex-1 truncate font-bold">{l.product}</span>
                <span className="shrink-0 text-xs text-foreground/60">{plural(l.videos.length)}</span>
              </label>
              {marcados.has(l.id) && (
                <input
                  value={links[l.id] || ""}
                  onChange={(e) => setLinks((x) => ({ ...x, [l.id]: e.target.value }))}
                  placeholder="Link do produto no TikTok Shop (opcional)"
                  aria-label={`Link do produto ${l.product} no TikTok Shop`}
                  maxLength={400}
                  className="mt-1.5 w-full rounded-md border border-foreground/10 bg-field px-2 py-1.5 text-xs"
                />
              )}
            </li>
          ))}
        </ul>
      </div>

      <div>
        <p className="text-sm font-black">2. Ritmo</p>
        <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="text-xs font-semibold text-foreground/70">
            Por produto, por dia
            <select value={porProduto} onChange={(e) => (setDraft(null), setPorProduto(Number(e.target.value)))} className={campo}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>{plural(n)}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-foreground/70">
            Começar em
            <input type="date" value={inicio} min={dayKey(new Date())} onChange={(e) => (setDraft(null), setInicio(e.target.value))} className={campo} />
          </label>
          <label className="text-xs font-semibold text-foreground/70">
            Das
            <input type="time" value={das} onChange={(e) => (setDraft(null), setDas(e.target.value))} className={campo} />
          </label>
          <label className="text-xs font-semibold text-foreground/70">
            Até
            <input type="time" value={ate} onChange={(e) => (setDraft(null), setAte(e.target.value))} className={campo} />
          </label>
        </div>
        {pendentes.length > 0 && (
          <label className="mt-2 flex items-start gap-2 text-xs">
            <input type="checkbox" checked={misturar} onChange={(e) => (setDraft(null), setMisturar(e.target.checked))} className="mt-0.5 accent-[var(--accent)]" />
            <span>
              Misturar com os {pendentes.length} já programados (os horários deles mudam). Desmarque se você já mandou a lista para o Muse.
            </span>
          </label>
        )}
        {porDiaTotal > 5 && (
          <p className="mt-2 rounded-md bg-amber-100 px-2 py-1 text-[11px] text-amber-900">
            São até {porDiaTotal} vídeos por dia numa conta só. É bastante: se der, divida entre 2 ou 3 contas.
          </p>
        )}
      </div>

      {erro && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}

      {!draft ? (
        <button type="button" onClick={montar} className="rounded-xl bg-brand px-4 py-3 font-black text-on-brand hover:bg-brand-dark">
          Montar programação ({plural(total)})
        </button>
      ) : (
        <div>
          <p className="text-sm font-black">
            3. Confira: {plural(draft.length)} em {plural(dias.length, "dia")}
          </p>
          <div className="mt-1.5 grid max-h-96 gap-2 overflow-y-auto pr-1">
            {dias.map((lista) => (
              <div key={dayKey(lista[0].at)}>
                <p className="text-xs font-bold text-accent-ink">{nomeDia(lista[0].at)}</p>
                <ul className="divide-y divide-foreground/5">
                  {lista.map((d) => (
                    <li key={d.ref} className="flex items-center gap-2 py-1 text-xs">
                      <b className="tabular-nums">{hora(d.at)}</b>
                      <span className="max-w-[45%] shrink-0 truncate font-semibold">{d.product}</span>
                      <span className="min-w-0 flex-1 truncate text-foreground/55">{d.hook}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={salvando} onClick={montar} className="rounded-xl bg-foreground/10 px-3 py-3 text-sm font-bold">
              🔀 Sortear de novo
            </button>
            <button type="button" disabled={salvando} onClick={salvar} className="flex-1 rounded-xl bg-brand px-4 py-3 font-black text-on-brand hover:bg-brand-dark disabled:opacity-60">
              {salvando ? "Salvando…" : "Salvar programação"}
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-foreground/55">Depois de salvar dá para mudar o horário de cada vídeo. Eles ficam guardados até o dia de postar.</p>
        </div>
      )}
    </section>
  );
}

function Programados({ agenda, onChange }: { agenda: Agenda; onChange: () => void }) {
  const [emailOn, setEmailOn] = useState(agenda.emailOn !== false);
  const [cancelar, setCancelar] = useState(false);
  const [erro, setErro] = useState("");
  const pendentes = agenda.posts.filter((p) => !p.postedAt);
  if (!agenda.posts.length) return null;
  const dias = porDia(agenda.posts.map((p) => ({ ...p, at: new Date(p.at) })));

  async function cancelarTudo() {
    const r = await fetch("/api/agenda", { method: "DELETE" }).catch(() => null);
    if (!r?.ok) return setErro("Não deu para cancelar. Tente de novo.");
    setCancelar(false);
    onChange();
  }
  async function trocarEmail(v: boolean) {
    setEmailOn(v);
    const r = await fetch("/api/agenda", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emailOn: v }) }).catch(() => null);
    if (!r?.ok) {
      setEmailOn(!v);
      setErro("Não deu para mudar o aviso. Tente de novo.");
    }
  }

  return (
    <section className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-black">Programados ({pendentes.length})</h2>
        {pendentes.length > 0 &&
          (cancelar ? (
            <span className="flex items-center gap-2 text-xs">
              Cancelar e apagar os {pendentes.length} vídeos?
              <button type="button" onClick={cancelarTudo} className="rounded-md bg-red-600 px-2 py-1 font-bold text-white">Sim, cancelar</button>
              <button type="button" onClick={() => setCancelar(false)} className="rounded-md bg-foreground/10 px-2 py-1 font-bold">Não</button>
            </span>
          ) : (
            <button type="button" onClick={() => setCancelar(true)} className="text-xs text-foreground/60 underline">Cancelar tudo</button>
          ))}
      </div>
      {agenda.hasEmail && (
        <label className="mt-1 flex items-center gap-2 text-xs">
          <input type="checkbox" checked={emailOn} onChange={(e) => trocarEmail(e.target.checked)} className="accent-[var(--accent)]" />
          Resumo do dia por e-mail, de manhã
        </label>
      )}
      {erro && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
      {pendentes.length > 0 && <MuseBox />}
      <div className="mt-3 grid gap-3">
        {dias.map((lista) => (
          <DiaPostagens key={dayKey(lista[0].at)} posts={lista} onChange={onChange} />
        ))}
      </div>
    </section>
  );
}
