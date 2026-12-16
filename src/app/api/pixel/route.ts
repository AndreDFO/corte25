import { connection } from "next/server";

// ID público do Pixel da Meta, lido na hora (o build do Railway não enxerga as variáveis).
export async function GET() {
  await connection();
  const id = (process.env.META_PIXEL_ID || "").replace(/\D/g, "");
  return Response.json({ id: id || null }, { headers: { "Cache-Control": "public, max-age=300" } });
}
