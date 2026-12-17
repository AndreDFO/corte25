// Guia de uso do Corte25 (17/12/2026). Fonte única para a página /como-usar e para o chat de ajuda do site.
// Discurso: edição de vídeo automatizada para vendas no TikTok Shop. Nunca falar em "multiplicar" vídeos.
export const PASSOS: { titulo: string; texto: string; dicas: string[] }[] = [
  {
    titulo: "Planeje (opcional, mas ajuda muito)",
    texto:
      "Na Área Criadores, escreva o produto ou cole o link. A IA monta o roteiro completo: 3 ganchos, 3 corpos e 3 chamadas, com a fala, o enquadramento e um teleprompter para ler enquanto grava.",
    dicas: ["Precisa estar logado.", "Tem a opção \"Sem aparecer\": só o produto na tela e a sua narração."],
  },
  {
    titulo: "Grave as partes curtas",
    texto:
      "Grave em pé (vertical, 9:16) três tipos de trecho: ganchos de 2 a 4 segundos (o começo que prende), corpos de 8 a 15 segundos (mostra o produto e o benefício) e chamadas (CTA) de 2 a 4 segundos (manda clicar no carrinho).",
    dicas: [
      "Cada gancho com um início diferente: dor, curiosidade ou o produto em uso.",
      "Luz de frente (janela ou ring light), celular parado e som sem barulho de fundo.",
      "Pode gravar só 1 de cada para começar, mas com 3 de cada saem mais vídeos diferentes.",
    ],
  },
  {
    titulo: "Suba os trechos no site",
    texto:
      "Na página inicial, coloque cada arquivo no bloco certo: Gancho, Corpo e CTA. No celular também dá para gravar direto pelo botão 🎥 Gravar de cada bloco.",
    dicas: ["Escreva o nome do produto e a oferta: eles ajudam a montar os textos e a legenda do post."],
  },
  {
    titulo: "Escolha a edição",
    texto:
      "Escolha quantos vídeos gerar (5, 10, 15, 20 ou 25; gerando 25 você ganha mais 2 grátis) e a música: o som do seu próprio vídeo ou uma música grátis pela busca. Os recursos VIP ligam legenda automática, textos na tela, corte dos silêncios, narração e transição suave.",
    dicas: [
      "Cada vídeo sai com uma edição diferente (recorte, ritmo, cor e estilo dos textos).",
      "Suba pelo menos 1 trecho em cada bloco; quanto mais trechos, mais combinações diferentes.",
    ],
  },
  {
    titulo: "Baixe e poste",
    texto:
      "Os vídeos aparecem em Meus vídeos. Baixe um por um ou todos em ZIP. Eles ficam guardados por 24 horas, então baixe logo.",
    dicas: [
      "Não poste todos de uma vez: espalhe ao longo do dia e da semana.",
      "Use a legenda e as hashtags que o site sugere e varie os produtos.",
    ],
  },
];

export const FAQ: [string, string][] = [
  ["Como funciona o teste grátis?", "Você gera 2 vídeos com marca d'água, com todos os recursos VIP liberados. É 1 teste por pessoa e não precisa de cartão."],
  ["Preciso aparecer no vídeo?", "Não. Dá para gravar só o produto e narrar. Na Área Criadores escolha \"Sem aparecer\" e a IA monta o roteiro assim."],
  ["Quanto tempo os vídeos ficam guardados?", "24 horas. Depois disso são apagados, então baixe assim que ficarem prontos."],
  ["Como pago e uso os créditos?", "Você compra vídeos avulsos ou um plano mensal por Pix ou boleto. O saldo aparece no topo do site e é descontado ao gerar."],
  ["O que o VIP inclui?", "Legenda automática, textos no vídeo, cortar partes sem som, narração pelo microfone, música e transição suave, além de 25 vídeos + 2 grátis por mês."],
  ["Os vídeos evitam bloqueio no TikTok?", "Cada vídeo sai com uma edição diferente, mas ninguém pode garantir o que a plataforma vai fazer. Siga as regras do TikTok Shop e não poste tudo de uma vez."],
  ["Em que formato saem os vídeos?", "Vertical 9:16, pronto para TikTok, Reels e Shorts."],
  ["Deu erro. O que faço?", "Clique no botão 💬 Dúvidas? no canto da tela, conte o que aconteceu e, se quiser, mande um print. A equipe analisa."],
];

// Texto corrido para a IA do chat responder dúvidas de uso.
export function guiaTexto() {
  const p = PASSOS.map((s, i) => `${i + 1}. ${s.titulo}: ${s.texto} ${s.dicas.join(" ")}`).join("\n");
  const f = FAQ.map(([q, a]) => `P: ${q}\nR: ${a}`).join("\n");
  return `PASSO A PASSO\n${p}\n\nPERGUNTAS FREQUENTES\n${f}\n\nPáginas: página inicial (gerar vídeos), /criadores (roteiro com IA), /meus-videos, /planos (preços), /afiliados (indique e ganhe), /como-usar (este guia).`;
}
