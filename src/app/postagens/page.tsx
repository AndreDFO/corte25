import Postagens from "./postagens";

const DESCRICAO =
  "Programe a postagem dos seus vídeos no TikTok: misture vários produtos, com horários variados, e deixe os próximos dias prontos.";

export const metadata = {
  title: "Programar postagens no TikTok · Corte25",
  description: DESCRICAO,
  alternates: { canonical: "/postagens" },
  openGraph: { type: "website", locale: "pt_BR", url: "/postagens", siteName: "Corte25", title: "Programar postagens no TikTok · Corte25", description: DESCRICAO },
};

export default function Page() {
  return <Postagens />;
}
