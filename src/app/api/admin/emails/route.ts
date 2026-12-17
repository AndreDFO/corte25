import { connection } from "next/server";
import { isOwnerAdmin, keyMatches } from "@/lib/admin";
import { sendRecoveryEmails, smtpReady } from "@/lib/emails";

// Agente de recuperação. GET mostra quem receberia agora (sem enviar); ?enviar=1 envia já.
export async function GET(req: Request) {
  await connection();
  const key = req.headers.get("x-admin-key") || "";
  if (!(key && keyMatches(key)) && !(await isOwnerAdmin())) return Response.json({ error: "Acesso negado." }, { status: 403 });
  const send = new URL(req.url).searchParams.get("enviar");
  const r = await sendRecoveryEmails({ dryRun: !send });
  return Response.json({ smtp: smtpReady(), ...r });
}
