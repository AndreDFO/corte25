import Link from "next/link";
import { FREE_VIDEOS, PACKAGES } from "@/lib/pricing";
import { PROMO } from "@/lib/promo";
import DemoButton from "./demo-button";

// Página de entrada dos anúncios (decisão do diretor, 19/12): 36 visitas na home e nenhum teste grátis.
// Uma mensagem só, o vídeo "antes e depois" (21/12: prova com produto real) mostrando o resultado, o que ter em mãos antes de testar e um botão para o teste.
const DESCRICAO = "Grave clipes curtos do produto no celular e receba vídeos editados para o TikTok Shop, com cortes, legenda, texto e música. Teste grátis, sem cartão.";

export const metadata = {
  title: "Teste grátis · Corte25",
  description: DESCRICAO,
  alternates: { canonical: "/comecar" },
  openGraph: { type: "website", locale: "pt_BR", url: "/comecar", siteName: "Corte25", title: "Teste grátis · Corte25", description: DESCRICAO },
};

const TER = [
  ["🎣", "3 ganchos", "3 a 8 segundos cada, chamando atenção de jeitos diferentes: \"Olha o que esse produto faz\"."],
  ["📦", "3 corpos", "5 a 15 segundos cada, mostrando o produto de ângulos diferentes."],
  ["👉", "3 chamadas", "3 a 8 segundos cada: \"Clica no carrinho\" ou \"Link aqui embaixo\"."],
];

export default function Page() {
  const menor = PACKAGES[0];
  return (
    <div className="mx-auto grid max-w-3xl gap-5 px-5 py-6 lg:py-8">
      <section className="grid gap-3 text-center">
        <p className="mx-auto rounded-full bg-accent px-3 py-1 text-xs font-bold text-white">Para quem vende no TikTok Shop</p>
        <h1 className="text-[32px] font-black leading-[1.05] tracking-tight sm:text-5xl">
          Você grava no celular.
          <br />
          <span className="text-accent-ink">O Corte25 edita sozinho.</span>
        </h1>
        <p className="text-base text-foreground/75">
          Cortes nas pausas, legenda, texto na tela e música, em vídeo 9:16 pronto para postar. Cada vídeo sai com uma edição diferente.
        </p>
        <Link href="/#gerar" className="mx-auto rounded-xl bg-accent px-6 py-3 text-lg font-black text-white shadow-sm hover:bg-accent-dark">
          Editar meus clipes grátis (até {FREE_VIDEOS} vídeos)
        </Link>
        <p className="text-xs text-foreground/55">Sem cartão. O teste sai com marca d&apos;água.</p>
      </section>

      <DemoButton />

      <p className="-mb-3 text-center text-sm font-bold">Antes e depois: clipes de uma chaleira, gravados no celular</p>
      <video
        src="/videos/antes-depois.mp4"
        poster="/videos/antes-depois.jpg"
        controls
        playsInline
        preload="metadata"
        className="mx-auto aspect-[9/16] w-full max-w-[320px] rounded-2xl bg-black shadow-lg"
      />

      <section className="grid gap-2 rounded-2xl bg-surface p-4 ring-1 ring-foreground/10">
        <p className="text-sm font-bold">Antes de testar, grave no celular 9 clipes curtos do seu produto. O Corte25 edita e você ganha até 25 edições em vídeo grátis:</p>
        <ul className="grid gap-2 sm:grid-cols-3">
          {TER.map(([e, t, d]) => (
            <li key={t} className="rounded-xl bg-foreground/5 p-3">
              <p className="text-2xl">{e}</p>
              <p className="font-black">{t}</p>
              <p className="text-xs text-foreground/70">{d}</p>
            </li>
          ))}
        </ul>
        <p className="text-xs text-foreground/60">Não precisa aparecer: pode filmar só o produto. Com menos clipes também funciona, só saem menos vídeos (4 clipes dão 2).</p>
      </section>

      <section className="grid gap-2 rounded-2xl bg-brand p-4 text-center text-on-brand">
        <p className="text-lg font-black">
          🎁 Até {PROMO.untilLabel}: compre qualquer pacote e ganhe +{PROMO.bonus} vídeos
        </p>
        <p className="text-sm">
          Use o cupom <b>{PROMO.code}</b>. Pacotes a partir de {menor.price} por {menor.credits * 25} vídeos.
        </p>
        <Link href="/planos" className="mx-auto rounded-lg bg-white/90 px-4 py-2 text-sm font-black text-accent-ink">
          Ver planos
        </Link>
      </section>

      <Link href="/#gerar" className="mx-auto rounded-xl bg-accent px-6 py-3 font-black text-white hover:bg-accent-dark">
        Fazer meu teste grátis
      </Link>
      <p className="text-center text-xs text-foreground/55">
        Dúvidas? Veja o <Link href="/como-usar" className="underline">passo a passo</Link> ou toque em 💬 Dúvidas? no canto da tela.
      </p>
    </div>
  );
}
