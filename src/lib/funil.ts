// Funil do site (19/12): conta, por dia, quantas sessões passam por cada passo até o teste grátis.
// Guardado em app_secrets ("funil:AAAA-MM-DD" → JSON {passo: n, "passo|origem": n}). Sem dado pessoal.
import { supabaseAdmin } from "./supabase-admin";

export const PASSOS = [
  "visita", // 1ª página da sessão
  "comecar", // abriu /comecar
  "clicou_testar", // clicou em "Testar grátis"
  "demo_clicou", // apertou "Ver funcionando agora" (exemplo com clipes da chaleira)
  "demo_quer_testar", // viu o exemplo e clicou em "Fazer com o meu produto"
  "guia_pulou", // fechou os balões de guia do gerador (1ª visita)
  "ganchos_gerou", // usou o gerador grátis de ganchos (/ganchos-tiktok-shop)
  "ganchos_quer_testar", // do gerador de ganchos, clicou em "Fazer o teste grátis"
  "viu_formulario", // o formulário de gerar apareceu na tela
  "primeiro_clipe", // adicionou o 1º clipe
  "tentou_enviar", // apertou gerar
  "erro_mistura", // faltou clipe
  "erro_whatsapp", // faltou WhatsApp
  "erro_envio", // falhou o envio
  "erro_combinacoes", // poucos clipes para o número de vídeos
  "erro_musica", // escolheu busca de música e não escolheu a música
  "erro_conexao", // a conexão caiu durante o envio
  "teste_ja_usado", // teste grátis já usado (402): abriu a tela de pagamento
  "enviando_saiu", // fechou ou saiu da página com o envio em andamento
  "distribuiu", // apertou "Distribuir meus vídeos nos 3 blocos"
  "teste_enviado", // teste grátis criado
  "planos", // abriu /planos
  "oferta_teste", // clicou "Quero sem marca" no fim do teste grátis
] as const;
export type Passo = (typeof PASSOS)[number];

const dia = (d = new Date()) => new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 10); // horário de Brasília

// Fila em memória: dois avisos ao mesmo tempo liam o mesmo JSON e um apagava o outro (20/12: visita < comecar).
let fila: Promise<unknown> = Promise.resolve();
export function contar(passo: Passo, origem: string) {
  const run = fila.then(() => contarAgora(passo, origem));
  fila = run.catch(() => {});
  return run;
}

async function contarAgora(passo: Passo, origem: string) {
  const key = `funil:${dia()}`;
  const db = supabaseAdmin();
  const { data } = await db.from("app_secrets").select("value").eq("key", key).maybeSingle();
  let v: Record<string, number> = {};
  try {
    v = data?.value ? JSON.parse(String(data.value)) : {};
  } catch {}
  v[passo] = (v[passo] || 0) + 1;
  const o = `${passo}|${origem}`;
  v[o] = (v[o] || 0) + 1;
  await db.from("app_secrets").upsert({ key, value: JSON.stringify(v), updated_at: new Date().toISOString() });
}

export async function lerFunil(dias: number) {
  const keys = Array.from({ length: dias }, (_, i) => `funil:${dia(new Date(Date.now() - i * 86400_000))}`);
  const { data } = await supabaseAdmin().from("app_secrets").select("key,value").in("key", keys);
  const out: Record<string, Record<string, number>> = {};
  for (const r of data || []) {
    try {
      out[String(r.key).slice(6)] = JSON.parse(String(r.value));
    } catch {}
  }
  return out;
}
