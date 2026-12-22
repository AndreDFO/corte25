import Link from "next/link";
import {
  AFFILIATE_LATER_PERCENT,
  AFFILIATE_MAX_PURCHASES,
  AFFILIATE_PERCENT,
  PACKAGES,
  REFERRAL_DISCOUNT,
  SUBSCRIPTIONS,
  brl,
} from "@/lib/pricing";

// Página pública do programa de afiliados (pedido do Andre, 16/12): explica a comissão sem precisar de conta.
// Discurso: edição de vídeo automatizada para vender no TikTok (nunca falar em multiplicar vídeos).
const DESCRICAO = `Indique o Corte25 e ganhe ${AFFILIATE_PERCENT}% nas ${AFFILIATE_MAX_PURCHASES} primeiras compras de cada indicado e ${AFFILIATE_LATER_PERCENT}% para sempre depois, direto na sua conta do Asaas.`;

export const metadata = {
  title: "Seja afiliado · Corte25",
  description: DESCRICAO,
  alternates: { canonical: "/afiliados" },
  openGraph: { type: "website", locale: "pt_BR", url: "/afiliados", siteName: "Corte25", title: "Seja afiliado · Corte25", description: DESCRICAO },
};

const comm = (value: number, percent: number) => Math.round(Math.round(value * 100) * percent / 100) / 100;
const CADASTRO = "/entrar?modo=cadastrar&volta=%2Fconta";

export default function Page() {
  const rows = [
    ...SUBSCRIPTIONS.map((s) => ({ id: s.id, label: `Assinatura ${(s.credits * 25).toLocaleString("pt-BR")} vídeos/mês`, value: s.value })),
    ...PACKAGES.map((p) => ({ id: `pacote-${p.credits}`, label: `Avulso ${(p.credits * 25).toLocaleString("pt-BR")} vídeos`, value: p.value })),
  ];
  const top = SUBSCRIPTIONS[SUBSCRIPTIONS.length - 1].value;
  return (
    <div className="mx-auto grid max-w-3xl gap-4 px-5 py-6 lg:py-8">
      <div>
        <p className="text-xs font-bold text-accent">💸 Programa de afiliados</p>
        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Indique o Corte25 e ganhe todo mês</h1>
        <p className="mt-1 text-sm text-foreground/70">
          O Corte25 faz edição de vídeo automatizada para quem vende no TikTok Shop. Você indica para outros vendedores e ganha{" "}
          <b>{AFFILIATE_PERCENT}%</b> nas {AFFILIATE_MAX_PURCHASES} primeiras compras de cada pessoa e <b>{AFFILIATE_LATER_PERCENT}% para sempre</b> depois,
          inclusive nas mensalidades.
        </p>
      </div>

      <section className="grid gap-2 rounded-2xl bg-surface p-4 ring-1 ring-foreground/10 sm:grid-cols-3">
        {[
          ["1", "Crie sua conta grátis", "Teste o Corte25: grave os clipes e ganhe até 25 edições em vídeo grátis, sem cartão. É bom conhecer o que vai indicar."],
          ["2", "Pegue seu link", "Em Minha conta › Indique e ganhe está o seu link e textos prontos para WhatsApp, grupos e redes."],
          ["3", "Receba no Asaas", "Cole o seu Wallet ID do Asaas (conta grátis). A comissão cai direto, sem pedir saque."],
        ].map(([n, t, d]) => (
          <div key={n} className="grid content-start gap-1 rounded-xl bg-foreground/5 p-3">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-brand text-sm font-black text-on-brand">{n}</span>
            <p className="text-sm font-bold">{t}</p>
            <p className="text-xs text-foreground/70">{d}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-2 rounded-2xl bg-surface p-4 ring-1 ring-foreground/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold">Quanto você ganha por indicado</p>
          <p className="text-xs">
            <span className="rounded-full bg-accent px-2 py-0.5 font-black text-white">{REFERRAL_DISCOUNT}% OFF para eles</span>{" "}
            <span className="rounded-full bg-brand px-2 py-0.5 font-black text-on-brand">{AFFILIATE_PERCENT}% para você</span>
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-foreground/60">
                <th className="py-1 pr-2 font-semibold">Plano</th>
                <th className="py-1 pr-2 font-semibold">Preço</th>
                <th className="py-1 pr-2 font-semibold">{AFFILIATE_MAX_PURCHASES} primeiras ({AFFILIATE_PERCENT}%)</th>
                <th className="py-1 font-semibold">Depois ({AFFILIATE_LATER_PERCENT}%)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-foreground/10">
                  <td className="py-1 pr-2">{r.label}</td>
                  <td className="whitespace-nowrap py-1 pr-2">{brl(r.value)}</td>
                  <td className="whitespace-nowrap py-1 pr-2 font-bold">{brl(comm(r.value, AFFILIATE_PERCENT))}</td>
                  <td className="whitespace-nowrap py-1 font-bold">{brl(comm(r.value, AFFILIATE_LATER_PERCENT))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-foreground/50">
          Exemplo: alguém assina o plano de 1.150 vídeos pelo seu link. Você recebe {brl(comm(top, AFFILIATE_PERCENT))} em cada uma das{" "}
          {AFFILIATE_MAX_PURCHASES} primeiras mensalidades e {brl(comm(top, AFFILIATE_LATER_PERCENT))} todo mês depois. Quem chega pelo seu link tem{" "}
          {REFERRAL_DISCOUNT}% de desconto na 1ª compra, e a comissão é sobre o valor pago.
        </p>
      </section>

      <section className="grid gap-1 rounded-2xl bg-surface p-4 text-sm ring-1 ring-foreground/10">
        <p className="font-bold">Para quem é</p>
        <ul className="list-disc space-y-0.5 pl-5 text-xs text-foreground/70">
          <li>Afiliados e vendedores do TikTok Shop que conhecem outros vendedores.</li>
          <li>Quem tem grupo de WhatsApp, Telegram ou Facebook sobre vendas online.</li>
          <li>Criadores de conteúdo que ensinam TikTok Shop.</li>
        </ul>
        <p className="mt-1 text-xs text-foreground/60">
          O que você indica: edições prontas para vender no TikTok, com cortes nas pausas, legenda automática, texto na tela e música, já em 9:16.
        </p>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand/15 p-4 ring-1 ring-brand/40">
        <div className="text-sm">
          <b>Pronto para começar?</b> Crie sua conta grátis e pegue seu link em Minha conta.
        </div>
        <Link href={CADASTRO} className="shrink-0 rounded-xl bg-brand px-4 py-2 text-sm font-black text-on-brand hover:bg-brand-dark">
          Quero ser afiliado
        </Link>
      </section>

      <p className="text-center text-xs text-foreground/50">
        Sem custo para participar. Pagamentos feitos pelo Asaas, com divisão automática da comissão. <Link href="/planos" className="underline">Ver planos</Link>
      </p>
    </div>
  );
}
