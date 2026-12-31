// Monta a programação de postagens (pedido do Andre, 31/12/2026): vários produtos já editados,
// X vídeos de cada produto por dia, produtos intercalados e horários variados, até acabar os vídeos.
// Função pura: roda na tela (prévia) e não depende do servidor.

export const MAX_PER_DAY = 20; // mesmo teto do exemplo da área Criadores
export const MAX_DAYS = 30;
export const MAX_QUEUE = 200; // vídeos guardados por conta
const MIN_GAP_MIN = 15;

export interface PlanVideo {
  ref: string;
  hook: string; // gancho usado: evita dois seguidos do mesmo produto com o mesmo começo
}
export interface PlanGroup {
  key: string; // produto
  videos: PlanVideo[];
}
export interface PlanSlot {
  ref: string;
  key: string;
  at: Date;
}
export interface PlanOptions {
  start: string; // AAAA-MM-DD (dia local)
  from: string; // HH:MM
  to: string;
  perProduct: number;
  now?: Date;
  random?: () => number;
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export function planPosts(groups: PlanGroup[], o: PlanOptions): PlanSlot[] {
  const rnd = o.random ?? Math.random;
  const now = o.now ?? new Date();
  const from = minutes(o.from);
  const to = minutes(o.to);
  const [y, m, d] = o.start.split("-").map(Number);
  if (!(to > from) || !y) return [];
  const left = groups.filter((g) => g.videos.length).map((g) => ({ key: g.key, videos: [...g.videos], lastHook: "" }));
  const out: PlanSlot[] = [];
  let lastKey = "";

  // Vai além do limite de propósito: a tela avisa quando passa de MAX_DAYS.
  for (let day = 0; day <= 400 && left.some((g) => g.videos.length); day++) {
    const base = new Date(y, m - 1, d + day);
    // Hoje: só do momento atual (+15 min) em diante, com menos vídeos se já passou parte do dia.
    const soonest = Math.ceil((now.getTime() + 15 * 60_000 - base.getTime()) / 60_000);
    const begin = Math.max(from, soonest);
    if (begin >= to) continue;
    const ratio = (to - begin) / (to - from);
    const full = left.reduce((a, g) => a + Math.min(o.perProduct, g.videos.length), 0);
    const count = Math.min(
      Math.min(full, MAX_PER_DAY) * ratio < 1 ? 1 : Math.floor(Math.min(full, MAX_PER_DAY) * ratio),
      Math.max(1, Math.floor((to - begin) / MIN_GAP_MIN)),
    );

    const usedToday = new Map<string, number>();
    const slot = (to - begin) / count;
    for (let i = 0; i < count; i++) {
      const can = left.filter((g) => g.videos.length && (usedToday.get(g.key) ?? 0) < o.perProduct);
      if (!can.length) break;
      // Nunca o mesmo produto em seguida, se houver outro. Entre os possíveis: quem postou menos hoje,
      // depois quem tem mais vídeos sobrando (para todos acabarem juntos), depois sorteio.
      const pool = can.some((g) => g.key !== lastKey) ? can.filter((g) => g.key !== lastKey) : can;
      const g = pool
        .map((x) => ({ x, u: usedToday.get(x.key) ?? 0, r: rnd() }))
        .sort((a, b) => a.u - b.u || b.x.videos.length - a.x.videos.length || a.r - b.r)[0].x;
      const at = g.videos.findIndex((v) => v.hook !== g.lastHook);
      const [v] = g.videos.splice(Math.max(0, at), 1);
      g.lastHook = v.hook;
      lastKey = g.key;
      usedToday.set(g.key, (usedToday.get(g.key) ?? 0) + 1);
      // Um pedaço do dia para cada vídeo e um minuto sorteado dentro dele (nunca colados um no outro).
      const min = Math.floor(begin + slot * (i + 0.15 + rnd() * 0.7));
      out.push({ ref: v.ref, key: g.key, at: new Date(y, m - 1, d + day, Math.floor(min / 60), min % 60) });
    }
  }
  return out;
}

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const hora = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
export const nomeDia = (d: Date) => {
  const t = d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" });
  return t[0].toUpperCase() + t.slice(1);
};
export const passaDoLimite = (d: Date) => d.getTime() > Date.now() + MAX_DAYS * 24 * 3600_000;
