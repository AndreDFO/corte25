import crypto from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";

// Envia a compra confirmada para a Meta (Conversions API), pelo servidor, quando o Asaas avisa o pagamento.
// Precisa de META_PIXEL_ID e META_CAPI_TOKEN no Railway; sem eles, não faz nada. Nunca derruba o webhook.
const sha = (v: string) => crypto.createHash("sha256").update(v.trim().toLowerCase()).digest("hex");

export async function sendPurchaseToMeta(p: { paymentId: string; userId: string; value: number; product: string }) {
  const pixel = (process.env.META_PIXEL_ID || "").replace(/\D/g, "");
  const token = process.env.META_CAPI_TOKEN || "";
  if (!pixel || !token) return;
  try {
    const { data } = await supabaseAdmin().auth.admin.getUserById(p.userId);
    const email = data?.user?.email;
    const body = {
      data: [
        {
          event_name: "Purchase",
          event_time: Math.floor(Date.now() / 1000),
          event_id: `pay_${p.paymentId}`, // a Meta ignora repetidos (o Asaas pode avisar mais de uma vez)
          action_source: "website",
          event_source_url: `${process.env.SITE_URL || "https://corte25.com.br"}/conta`,
          user_data: { ...(email ? { em: [sha(email)] } : {}), external_id: [sha(p.userId)] },
          custom_data: { currency: "BRL", value: Number(p.value), content_ids: [p.product], content_type: "product" },
        },
      ],
    };
    const r = await fetch(`https://graph.facebook.com/v21.0/${pixel}/events?access_token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok) console.warn("[meta] compra não enviada:", r.status, (await r.text()).slice(0, 200));
  } catch (err) {
    console.warn("[meta] compra não enviada:", (err as Error).message);
  }
}
