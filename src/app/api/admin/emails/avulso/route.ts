import { connection } from "next/server";
import { isOwnerAdmin, keyMatches } from "@/lib/admin";
import { sendOneEmail } from "@/lib/emails";

// POST { para, assunto, texto }: envia 1 e-mail pelo remetente do site (contato@corte25.com.br). Só admin.
export async function POST(req: Request) {
  await connection();
  const key = req.headers.get("x-admin-key") || "";
  if (!(key && keyMatches(key)) && !(await isOwnerAdmin())) return Response.json({ error: "Acesso negado." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { para?: string; assunto?: string; texto?: string };
  try {
    const r = await sendOneEmail(String(b.para || "").trim(), String(b.assunto || ""), String(b.texto || ""));
    return Response.json({ ok: true, ...r });
  } catch (e) {
    return Response.json({ ok: false, error: (e as Error).message }, { status: 400 });
  }
}
