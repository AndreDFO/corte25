import Link from "next/link";
import { FAQ, PASSOS } from "@/lib/guia";

const DESCRICAO = "Passo a passo do Corte25: como planejar, gravar, subir os trechos e gerar seus vídeos editados para vender no TikTok Shop.";

export const metadata = {
  title: "Como usar · Corte25",
  description: DESCRICAO,
  alternates: { canonical: "/como-usar" },
  openGraph: { type: "website", locale: "pt_BR", url: "/como-usar", siteName: "Corte25", title: "Como usar · Corte25", description: DESCRICAO },
};

export default function Page() {
  return (
    <div className="mx-auto grid max-w-3xl gap-4 px-5 py-6 lg:py-8">
      <div>
        <p className="text-xs font-bold text-accent">📘 Guia rápido</p>
        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Como usar o Corte25</h1>
        <p className="mt-1 text-sm text-foreground/70">
          Você grava partes curtas uma vez e o Corte25 faz a edição automática: junta os trechos na ordem certa, coloca texto, legenda e música e
          entrega cada vídeo com uma edição diferente.
        </p>
      </div>

      <ol className="grid gap-2">
        {PASSOS.map((p, i) => (
          <li key={p.titulo} className="grid gap-1 rounded-2xl bg-surface p-4 ring-1 ring-foreground/10">
            <p className="flex items-center gap-2 text-sm font-bold">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand text-sm font-black text-on-brand">{i + 1}</span>
              {p.titulo}
            </p>
            <p className="text-sm text-foreground/80">{p.texto}</p>
            <ul className="mt-1 grid gap-0.5 text-xs text-foreground/65">
              {p.dicas.map((d) => (
                <li key={d}>• {d}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap gap-2">
        <Link href="/#criar" className="rounded-xl bg-accent px-4 py-2 text-sm font-black text-white">Testar grátis (2 vídeos)</Link>
        <Link href="/criadores" className="rounded-xl bg-brand px-4 py-2 text-sm font-black text-on-brand">Criar meu roteiro</Link>
      </div>

      <section className="grid gap-2 rounded-2xl bg-surface p-4 ring-1 ring-foreground/10">
        <h2 className="text-lg font-black">Perguntas frequentes</h2>
        {FAQ.map(([q, a]) => (
          <details key={q} className="rounded-xl bg-foreground/5 px-3 py-2">
            <summary className="cursor-pointer text-sm font-bold">{q}</summary>
            <p className="mt-1 text-sm text-foreground/75">{a}</p>
          </details>
        ))}
        <p className="text-xs text-foreground/60">Ainda com dúvida? Clique no botão 💬 Dúvidas? no canto da tela.</p>
      </section>
    </div>
  );
}
