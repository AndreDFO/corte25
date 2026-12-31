import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { isSafe, riskyReason, safeHashtags } from "./compliance";

export interface CopyItem {
  hook: string;
  caption: string;
  cta: string;
  hashtags: string[];
}

const CopySchema = z.object({
  items: z.array(
    z.object({
      hook: z.string(),
      caption: z.string(),
      cta: z.string(),
      hashtags: z.array(z.string()),
    }),
  ),
});

const SYSTEM = `Você é um copywriter especialista em vídeos curtos que vendem no TikTok Shop Brasil.
Escreva em português do Brasil, linguagem natural de criador de conteúdo.
REGRAS DO TIKTOK SHOP (obrigatórias, quebrar qualquer uma pode banir a conta do vendedor):
- Nada de promessa absoluta ou superlativo: não use "garantido", "100%", "definitivo", "milagre", "o melhor", "número 1", "nunca mais", "sem risco".
- Nada de saúde, corpo ou resultado: não fale em curar, tratar, emagrecer, perder peso, rejuvenescer, "antes e depois", doenças ou resultados em X dias.
- Nada de urgência ou escassez falsa: não use "acabando", "últimas unidades", "só hoje", "corre", "vai esgotar".
- Não mande para fora do app: nada de WhatsApp, link na bio, Instagram, site, Shopee, Mercado Livre ou outras lojas.
- Não fale em grátis, brinde, sorteio, cupom ou frete grátis.
- Não invente preço, desconto, prazo de entrega ou avaliação. Use só o que estiver nos detalhes do produto.
- Não peça curtida, comentário, seguidor ou compartilhamento. Não use palavrão nem termo sensível.
- Não compare com marcas concorrentes.
Cada item precisa de um ângulo diferente: dor do dia a dia, curiosidade, opinião sincera, "achadinho", unboxing, tutorial rápido, POV, uso no dia a dia, presente, praticidade, etc.
- hook: aparece na tela nos 3 primeiros segundos. Máximo 45 caracteres. Sem emojis.
- cta: texto final na tela. Máximo 32 caracteres. Sem emojis. Ex.: "Toca no carrinho laranja".
- caption: legenda do post, até 150 caracteres, pode ter 1 ou 2 emojis.
- hashtags: 3 a 5, sem o símbolo #, minúsculas, sem espaços, sobre o produto e a categoria (nada de fyp, viral ou seguidores).`;

// Andre (31/12): títulos e legendas não podem repetir no mesmo lote nem ficar iguais entre produtos.
// Por isso: a IA recebe uma direção sorteada, há modelos reserva, itens repetidos são descartados e
// o que faltar vem de um banco grande de modelos prontos, embaralhado a cada lote.
const MODELOS_RESERVA = ["claude-sonnet-5-6", "claude-haiku-5-5"];
const chave = (t: string) => t.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");

export async function generateCopy(
  product: string,
  details: string,
  count: number,
  model?: string,
): Promise<{ items: CopyItem[]; source: "claude" | "template" }> {
  const items: CopyItem[] = [];
  const vistos = new Set<string>();
  const add = (i: CopyItem) => {
    const k = chave(i.hook);
    const kc = chave(i.caption);
    if (!i.hook || !k || vistos.has(k) || (kc && vistos.has("c:" + kc))) return;
    vistos.add(k);
    if (kc) vistos.add("c:" + kc);
    items.push(i);
  };
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) {
    const client = new Anthropic();
    const modelos = [...new Set([model || process.env.CLAUDE_MODEL || "claude-opus-5-5", ...MODELOS_RESERVA])];
    for (const m of modelos) {
      if (items.length >= count) break;
      try {
        const falta = count - items.length;
        const ja = items.length ? `\nJá tenho estes hooks, não repita nem parecido: ${items.map((i) => `"${i.hook}"`).join(", ")}.` : "";
        const response = await client.messages.parse({
          model: m,
          max_tokens: 16000,
          system: SYSTEM,
          // Haiku não aceita "effort": só manda para os outros modelos.
          output_config: m.includes("haiku") ? { format: zodOutputFormat(CopySchema) } : { effort: "low", format: zodOutputFormat(CopySchema) },
          messages: [
            {
              role: "user",
              content: `Produto: ${product || "(sem nome: não invente nome, fale do produto de forma genérica)"}\nDetalhes do produto e da oferta: ${details || "(não informado)"}\n\n${direcaoCopy()}${ja}\n\nCrie exatamente ${falta} itens. Todos os hooks, legendas e CTAs precisam ser DIFERENTES entre si (nenhum repetido, nenhum só com uma palavra trocada) e falar deste produto, não de qualquer produto.`,
            },
          ],
        });
        if (response.stop_reason === "refusal" || !response.parsed_output) {
          console.warn(`[copy] ${m} sem itens (stop_reason=${response.stop_reason})`);
          continue;
        }
        // Itens com termo de risco são descartados e trocados por modelos prontos seguros.
        for (const i of response.parsed_output.items.map(clean)) {
          if (isSafe(i.hook, i.cta, i.caption)) add(i);
          else console.warn(`[copy] item descartado (${riskyReason(`${i.hook} ${i.cta} ${i.caption}`)}): ${i.hook}`);
        }
      } catch (err) {
        console.error(`[copy] falha ao chamar ${m}:`, err);
      }
    }
  }
  const fromAi = items.length;
  if (items.length < count) {
    if (fromAi) console.warn(`[copy] IA entregou ${fromAi} de ${count}; completando com modelos prontos`);
    else console.warn("[copy] IA não entregou itens, usando modelos prontos");
    for (const i of templateCopy(product, count * 2)) {
      if (items.length >= count) break;
      add(i);
    }
    // Último recurso (banco esgotado): numera para nunca repetir o título no mesmo lote.
    for (let n = 0; items.length < count; n++) {
      const base = templateCopy(product, 1, n)[0];
      items.push({ ...base, hook: `${base.hook} (${items.length + 1})` });
    }
  }
  return { items: items.slice(0, count), source: fromAi ? "claude" : "template" };
}

const DIRECOES = ["dor do dia a dia", "curiosidade", "opinião sincera", "achadinho", "unboxing", "tutorial rápido", "POV", "uso no dia a dia", "presente", "praticidade", "teste ao vivo", "comparação com o jeito antigo", "detalhe escondido", "pergunta para o público", "erro comum", "rotina da manhã", "para quem é", "reação", "lista de motivos", "história curta"];
const TONS_COPY = ["empolgado", "calmo e sincero", "bem-humorado", "direto ao ponto", "curioso", "acolhedor"];
function sorteia<T>(arr: T[], n = arr.length): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}
function direcaoCopy() {
  return `Direção deste lote (sorteada, siga): comece pelos ângulos ${sorteia(DIRECOES, 6).join(", ")}; tom ${sorteia(TONS_COPY, 1)[0]}. Evite hooks prontos de internet como "ninguém me contou sobre isso", "achadinho que vale cada centavo" e "para de rolar".`;
}

function clean(i: CopyItem): CopyItem {
  return {
    hook: i.hook.trim().slice(0, 60),
    cta: i.cta.trim().slice(0, 40),
    caption: i.caption.trim().slice(0, 220),
    hashtags: safeHashtags(i.hashtags.map((h) => h.replace(/[^\p{L}\p{N}_]/gu, "").toLowerCase()).filter(Boolean)).slice(0, 5),
  };
}

// Modelos prontos (quando a IA falha). Revisados contra as regras do TikTok Shop:
// sem promessa absoluta, sem saúde/resultado, sem urgência falsa, sem grátis e sem mandar para fora do app.
// O banco é embaralhado a cada lote, então dois lotes (ou dois produtos) não saem na mesma ordem.
const HOOKS = [
  "Ninguém me contou sobre isso antes",
  "Achadinho que vale cada centavo",
  "Para de rolar, olha isso",
  "Eu não acreditei até testar",
  "O que eu queria ter comprado antes",
  "POV: você finalmente achou {p}",
  "3 motivos para ter {p}",
  "Isso aqui facilitou meu dia a dia",
  "Testei {p} que todo mundo comenta",
  "Barato e funciona? Vem ver",
  "Todo mundo tá perguntando dele",
  "Olha como {p} funciona na prática",
  "Antes de comprar {p}, veja isso",
  "Um detalhe que pouca gente repara",
  "Comprei pelo TikTok e chegou assim",
  "Vale a pena? Minha opinião sincera",
  "Esse é o meu favorito do ano",
  "Unboxing de {p} mais pedido",
  "Se você tem esse problema, assiste",
  "Uma das minhas compras favoritas",
  "Olha o que {p} faz",
  "Achei que era caro, olha só",
  "Só descobri agora e tô chocada",
  "Ideia de presente que agrada",
  "Testei por uma semana, olha",
  "{p}: vale ou não vale?",
  "Minha rotina mudou com {p}",
  "Você usa {p} do jeito certo?",
  "{p} que salvou minha manhã",
  "Respondendo: {p} é bom mesmo?",
  "Abri {p} na frente de vocês",
  "Como eu uso {p} todo dia",
  "Erro que eu cometia antes de {p}",
  "Repara nesse detalhe de {p}",
  "Tamanho real de {p} na mão",
  "Quem precisa de {p}?",
  "Primeira impressão de {p}",
  "{p} em 10 segundos",
  "Dei de presente e amaram",
  "Coisas que deixam a casa prática",
  "Teste rápido: funciona ou não?",
  "Gente, olha esse acabamento",
  "Pequeno, mas resolve muito",
  "Por que eu comprei de novo",
  "O que vem na caixa de {p}",
  "Jeito antigo x jeito com {p}",
  "Me pediram pra mostrar de perto",
  "Comprinha que eu indico",
  "Organização que dá gosto de ver",
  "Simples assim, olha só",
];
const CTAS = [
  "Toca no carrinho laranja",
  "Tá no carrinho aqui embaixo",
  "Garanta o seu no carrinho",
  "Confere no carrinho",
  "Clica no carrinho",
  "Escolha o seu no carrinho",
  "Veja no carrinho laranja",
  "Carrinho aqui embaixo",
];
const LEGENDAS = [
  "Você também precisava disso? {e} {p} mostrado de perto.",
  "Testei {p} na rotina e conto tudo {e}",
  "Minha opinião sincera sobre {p} {e}",
  "Dica rápida de hoje: {p} {e}",
  "Quem aí já conhecia {p}? {e}",
  "{p} de perto, sem filtro {e}",
  "Olha como eu uso {p} no dia a dia {e}",
  "Pra quem vive correndo: {p} {e}",
  "Detalhes de {p} que a foto não mostra {e}",
  "Uma ideia de presente: {p} {e}",
  "Unboxing de {p} {e} O que acharam?",
  "Resolvi testar {p} e mostrei tudo {e}",
  "{p}: prático e fácil de usar {e}",
  "Respondendo quem perguntou de {p} {e}",
  "Casa mais prática com {p} {e}",
  "Primeira vez usando {p} {e}",
  "Salva pra lembrar depois: {p} {e}",
  "Vale a pena? Mostro {p} na prática {e}",
];
// Sem nome do produto (ou nome com termo de risco): legendas que não citam o nome.
const LEGENDAS_SEM_NOME = [
  "Você também precisava disso? {e}",
  "Testei na rotina e conto tudo {e}",
  "Minha opinião sincera {e}",
  "Dica rápida de hoje {e}",
  "Quem aí já conhecia? {e}",
  "De perto, sem filtro {e}",
  "Olha como eu uso no dia a dia {e}",
  "Detalhes que a foto não mostra {e}",
  "Uma ideia de presente {e}",
  "Casa mais prática {e}",
];
const FECHOS = ["", " Me conta o que achou.", " Mostro tudo no vídeo.", " Salva pra lembrar.", " Assiste até o fim.", " O que vocês acharam?"];
const EMOJIS = ["😍", "✨", "👀", "🛒", "💡", "🙌", "👇", "🔥", "💛", "😉"];

export function templateCopy(product: string, count: number, offset = 0): CopyItem[] {
  const p = product.trim() || "produto";
  // Se o nome do produto tiver termo de risco, os textos não citam o nome.
  const nameOk = isSafe(p) && product.trim().length > 0;
  const tag = p.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
  const hooks = sorteia(HOOKS.filter((h) => nameOk || !h.includes("{p}")));
  const legendas = sorteia(nameOk ? LEGENDAS : LEGENDAS_SEM_NOME);
  const ctas = sorteia(CTAS);
  const emojis = sorteia(EMOJIS);
  const fechos = sorteia(FECHOS);
  const extras = sorteia(["achadinhos", "comprinhas", "dicadecompra", "casaorganizada", "praticidade", "recebidos", "rotina", "utilidades"]);
  return Array.from({ length: count }, (_, k) => {
    const i = k + offset;
    const hook = hooks[i % hooks.length].replace("{p}", p);
    const leg = legendas[i % legendas.length];
    // Legenda = frase × fecho, andando em passos diferentes, para não repetir nem com 27 vídeos.
    const fecho = fechos[(i + Math.floor(i / legendas.length)) % fechos.length];
    const caption = (leg.replace("{p}", p).replace("{e}", emojis[i % emojis.length]) + fecho).trim();
    return {
      hook,
      cta: ctas[i % ctas.length],
      caption,
      hashtags: safeHashtags(["tiktokshop", extras[i % extras.length], extras[(i + 3) % extras.length], nameOk && tag ? tag : "comprinhas"]),
    };
  });
}
