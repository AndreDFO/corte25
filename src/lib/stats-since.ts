// "Zerar contadores" do admin: as estatísticas só contam o que aconteceu depois desta data.
// Nada é apagado; a data fica em app_secrets (key "stats_since").
import { supabaseAdmin } from "./supabase-admin";

export async function getStatsSince(): Promise<string> {
  try {
    const { data } = await supabaseAdmin().from("app_secrets").select("value").eq("key", "stats_since").maybeSingle();
    return (data?.value as string) || "";
  } catch {
    return "";
  }
}

export async function setStatsSince(iso: string) {
  await supabaseAdmin().from("app_secrets").upsert({ key: "stats_since", value: iso, updated_at: new Date().toISOString() });
}
