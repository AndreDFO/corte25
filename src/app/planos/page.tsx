import Link from "next/link";
import PlanPicker from "../plan-picker";
import { FREE_VIDEOS, PACKAGES, SUBSCRIBER_VIP_VIDEOS, SUBSCRIPTION_OPTIONS, VIP_FEATURE_LIST, VIP_PRICE, brl } from "@/lib/pricing";

// Página pública de planos (pedido do Andre, 16/12): o visitante vê os preços sem login.
// Ao escolher um plano vai para /conta?comprar=..., que pede o cadastro e depois volta para a compra.
const DESCRICAO = "Preços do Corte25: pacotes avulsos a partir de R$ 7,99, assinaturas mensais e plano VIP. Teste grátis: você grava os clipes e ganha até 25 edições em vídeo, sem cartão.";

export const metadata = {
  title: "Planos e preços · Corte25",
  description: DESCRICAO,
  alternates: { canonical: "/planos" },
  openGraph: { type: "website", locale: "pt_BR", url: "/planos", siteName: "Corte25", title: "Planos e preços · Corte25", description: DESCRICAO },
};

export default function Page() {
  return (
    <div className="mx-auto grid max-w-3xl gap-4 px-5 py-6 lg:py-8">
      <div>
        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Planos e preços</h1>
        <p className="mt-1 text-sm text-foreground/70">
          Cada 25 vídeos gerados de uma vez ganham <b>+2 grátis</b>. Você só cria a conta na hora de pagar, e o saldo fica guardado nela.
        </p>
      </div>

      <section className="grid gap-2 rounded-2xl bg-surface p-4 ring-1 ring-foreground/10">
        <p className="text-sm font-bold">Escolha seu pacote de vídeos</p>
        <PlanPicker
          avulsos={PACKAGES.map((x) => ({
            id: `pacote-${x.credits}`,
            videos: x.credits * 25,
            price: x.price,
            per: x.perBatch,
            tag: x.tag || (x.best ? "economia" : undefined),
          }))}
          mensais={SUBSCRIPTION_OPTIONS.map((x, i) => ({
            id: x.id,
            videos: x.credits * 25,
            price: x.price,
            per: x.perBatch,
            highlight: i === 0,
            tag: i === 0 ? "popular" : undefined,
          }))}
        />
        <p className="text-[11px] text-foreground/50">
          Assinantes ganham {SUBSCRIBER_VIP_VIDEOS} vídeos VIP por mês e podem juntar o VIP na mesma cobrança. Cancele quando quiser.
        </p>
      </section>

      <section id="vip" className="grid scroll-mt-24 gap-2 rounded-2xl border-2 border-accent/40 bg-surface p-4 ring-1 ring-foreground/10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs text-foreground/60">⭐ Plano VIP</p>
            <p className="text-2xl font-black leading-none">
              {brl(VIP_PRICE)} <span className="text-base font-bold text-foreground/60">/mês</span>
            </p>
            <p className="mt-1 text-xs text-foreground/60">Inclui 25 vídeos (+2 grátis) por mês.</p>
          </div>
          <a href="/conta?comprar=vip" className="shrink-0 rounded-xl bg-accent px-4 py-2 text-sm font-black text-white hover:bg-accent-dark">
            Quero ser VIP
          </a>
        </div>
        <p className="text-xs text-foreground/70">
          Libera em todos os vídeos: {VIP_FEATURE_LIST.map((f) => f.label.toLowerCase()).join(", ").replace(/, ([^,]*)$/, " e $1")}.
        </p>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand/15 p-4 ring-1 ring-brand/40">
        <div className="text-sm">
          <b>Quer testar antes?</b> Grave os clipes do seu produto e ganhe até {FREE_VIDEOS} edições em vídeo grátis, com todos os recursos VIP, sem cartão e sem cadastro.
        </div>
        <Link href="/#criar" className="shrink-0 rounded-xl bg-brand px-4 py-2 text-sm font-black text-on-brand hover:bg-brand-dark">
          Testar grátis
        </Link>
      </section>

      <p className="text-center text-xs text-foreground/50">
        Pagamento por Pix, cartão ou boleto, pelo Asaas. Os créditos entram na sua conta assim que o pagamento é confirmado.
      </p>
    </div>
  );
}
