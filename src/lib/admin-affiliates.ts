import { supabaseAdmin } from "./supabase-admin";
import { AFFILIATE_PERCENT } from "./pricing";

export type AffiliateRow = {
  code: string;
  name: string | null;
  email: string | null;
  wallet: boolean;
  referrals: number;
  sales: number;
  revenue: number;
  commission: number;
  since: string;
};

// Quadro de afiliados do Admin (pedido do Andre, 16/12): quem já cadastrou o Wallet ID do Asaas
// ou já trouxe alguém pelo link, com indicados, vendas pagas e comissão.
export async function adminAffiliates(): Promise<AffiliateRow[]> {
  const db = supabaseAdmin();
  const [{ data: withWallet }, { data: referred }, { data: paid }] = await Promise.all([
    db.from("profiles").select("ref_code").not("affiliate_wallet_id", "is", null).limit(5000),
    db.from("profiles").select("referred_by").not("referred_by", "is", null).limit(20000),
    db.from("payments").select("value, affiliate_code, affiliate_percent").not("affiliate_code", "is", null).in("status", ["CONFIRMED", "RECEIVED"]).limit(20000),
  ]);
  const refCount = new Map<string, number>();
  for (const r of referred ?? []) refCount.set(r.referred_by, (refCount.get(r.referred_by) ?? 0) + 1);
  const money = new Map<string, { sales: number; revenue: number; commission: number }>();
  for (const p of paid ?? []) {
    const m = money.get(p.affiliate_code) ?? { sales: 0, revenue: 0, commission: 0 };
    const v = Number(p.value) || 0;
    m.sales += 1;
    m.revenue += v;
    m.commission += (v * Number(p.affiliate_percent ?? AFFILIATE_PERCENT)) / 100;
    money.set(p.affiliate_code, m);
  }
  const codes = new Set<string>([...(withWallet ?? []).map((r) => r.ref_code).filter(Boolean), ...refCount.keys(), ...money.keys()]);
  if (!codes.size) return [];
  const { data: people } = await db
    .from("profiles")
    .select("ref_code, name, email, affiliate_wallet_id, created_at")
    .in("ref_code", [...codes]);
  const rows = (people ?? []).map((p) => {
    const m = money.get(p.ref_code) ?? { sales: 0, revenue: 0, commission: 0 };
    return {
      code: p.ref_code,
      name: p.name,
      email: p.email,
      wallet: Boolean(p.affiliate_wallet_id),
      referrals: refCount.get(p.ref_code) ?? 0,
      sales: m.sales,
      revenue: Math.round(m.revenue * 100) / 100,
      commission: Math.round(m.commission * 100) / 100,
      since: p.created_at,
    };
  });
  return rows.sort((a, b) => b.commission - a.commission || b.referrals - a.referrals || (a.since < b.since ? 1 : -1));
}
