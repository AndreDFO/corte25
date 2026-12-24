import Link from "next/link";
import Gerador from "./gerador";

// Ferramenta grátis para atrair busca do Google (24/12): "gancho para vídeo TikTok Shop", "ideias de vídeo para vender".
const TITULO = "Gerador de ganchos para vídeos do TikTok Shop (grátis)";
const DESCRICAO =
  "Digite o produto e receba 9 ganchos, legendas e chamadas para seus vídeos de venda no TikTok Shop. Grátis, sem cadastro, dentro das regras da plataforma.";

export const metadata = {
  title: `${TITULO} · Corte25`,
  description: DESCRICAO,
  alternates: { canonical: "/ganchos-tiktok-shop" },
  openGraph: { type: "website", locale: "pt_BR", url: "/ganchos-tiktok-shop", siteName: "Corte25", title: TITULO, description: DESCRICAO },
};

const DICAS = [
  ["O gancho decide tudo", "Nos 3 primeiros segundos a pessoa decide se continua. Texto curto na tela e o produto já aparecendo."],
  ["Teste vários ganchos", "O mesmo vídeo com começos diferentes alcança pessoas diferentes. Grave 3 começos e veja qual vende mais."],
  ["Sem promessa exagerada", "Nada de \"garantido\", \"100%\", \"só hoje\" ou resultado de saúde: o TikTok Shop derruba esse tipo de vídeo."],
  ["Chamada no fim", "Feche mandando para o carrinho: \"Toca no carrinho laranja\" funciona melhor que \"link na bio\"."],
];

export default function Page() {
  return (
    <div className="mx-auto grid max-w-2xl gap-5 px-5 py-6 lg:py-8">
      <section className="grid gap-2 text-center">
        <p className="mx-auto rounded-full bg-accent px-3 py-1 text-xs font-bold text-white">Ferramenta grátis</p>
        <h1 className="text-3xl font-black leading-tight tracking-tight sm:text-4xl">Gerador de ganchos para o TikTok Shop</h1>
        <p className="text-foreground/75">
          Escreva o produto e receba 9 ganchos para o começo do vídeo, com legenda, hashtags e chamada final. Sem cadastro.
        </p>
      </section>

      <Gerador />

      <section className="grid gap-2">
        <h2 className="text-xl font-black">Como usar os ganchos para vender mais</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {DICAS.map(([t, d]) => (
            <div key={t} className="rounded-xl border border-foreground/10 bg-surface p-3">
              <p className="font-bold">{t}</p>
              <p className="text-sm text-foreground/70">{d}</p>
            </div>
          ))}
        </div>
        <p className="text-sm text-foreground/70">
          Gravou? O <Link href="/comecar" className="font-bold underline">Corte25</Link> edita seus clipes sozinho: corta as pausas, põe legenda,
          texto na tela e música, e entrega vários vídeos diferentes para você postar.
        </p>
      </section>
    </div>
  );
}
