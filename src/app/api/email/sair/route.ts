import { timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { optOutToken } from "@/lib/emails";

// Link "não quero mais receber" dos e-mails de recuperação.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const u = url.searchParams.get("u") || "";
  const t = url.searchParams.get("t") || "";
  const good = optOutToken(u);
  const ok = /^[0-9a-f-]{36}$/i.test(u) && t.length === good.length && timingSafeEqual(Buffer.from(t), Buffer.from(good));
  if (ok) await supabaseAdmin().from("profiles").update({ email_opt_out: true }).eq("id", u);
  const msg = ok ? "Pronto, você não vai mais receber esses e-mails do Corte25." : "Link inválido.";
  return new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Corte25</title><body style="font-family:Arial,sans-serif;padding:40px;text-align:center"><p style="font-size:18px">${msg}</p><p><a href="/">Voltar ao Corte25</a></p></body>`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}
