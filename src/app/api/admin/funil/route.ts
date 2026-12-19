import { connection } from "next/server";
import { isOwnerAdmin, keyMatches } from "@/lib/admin";
import { PASSOS, lerFunil } from "@/lib/funil";

// GET /api/admin/funil?dias=7 → passos por dia (e por origem: "passo|meta", "passo|grupo"...).
export async function GET(req: Request) {
  await connection();
  const key = req.headers.get("x-admin-key") || "";
  if (!((key && keyMatches(key)) || (await isOwnerAdmin()))) return Response.json({ error: "Acesso negado." }, { status: 403 });
  const dias = Math.min(60, Math.max(1, Number(new URL(req.url).searchParams.get("dias")) || 7));
  const porDia = await lerFunil(dias);
  const total: Record<string, number> = {};
  for (const d of Object.values(porDia)) for (const p of PASSOS) total[p] = (total[p] || 0) + (d[p] || 0);
  return Response.json({ passos: PASSOS, total, porDia });
}
