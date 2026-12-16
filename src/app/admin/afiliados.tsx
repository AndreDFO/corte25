import type { AffiliateRow } from "@/lib/admin-affiliates";
import { brl } from "@/lib/pricing";

// Quadro "Afiliados" do Admin: quem cadastrou Wallet ID ou já indicou alguém.
export default function Afiliados({ rows }: { rows: AffiliateRow[] }) {
  const total = rows.reduce((a, r) => a + r.commission, 0);
  const ativos = rows.filter((r) => r.wallet).length;
  return (
    <div className="grid min-w-0 gap-3 rounded-2xl bg-surface p-4 ring-1 ring-foreground/10 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-black">Afiliados</h2>
        <p className="text-xs text-foreground/60">
          {rows.length} no total · {ativos} com Wallet ID · {brl(total)} de comissão
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-lg bg-foreground/5 px-3 py-2 text-sm text-foreground/60">
          Ninguém cadastrou Wallet ID nem indicou alguém ainda. A página pública é corte25.com.br/afiliados.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-foreground/60">
                <th className="py-1 pr-2 font-semibold">Afiliado</th>
                <th className="py-1 pr-2 font-semibold">Código</th>
                <th className="py-1 pr-2 font-semibold">Wallet</th>
                <th className="py-1 pr-2 font-semibold">Indicados</th>
                <th className="py-1 pr-2 font-semibold">Vendas</th>
                <th className="py-1 pr-2 font-semibold">Faturamento</th>
                <th className="py-1 font-semibold">Comissão</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.code} className="border-t border-foreground/10 align-top">
                  <td className="py-1 pr-2">
                    <span className="font-semibold">{r.name || "Sem nome"}</span>
                    <br />
                    <span className="break-all text-foreground/60">{r.email}</span>
                  </td>
                  <td className="py-1 pr-2 font-mono">{r.code}</td>
                  <td className="py-1 pr-2">{r.wallet ? "✅" : "—"}</td>
                  <td className="py-1 pr-2">{r.referrals}</td>
                  <td className="py-1 pr-2">{r.sales}</td>
                  <td className="whitespace-nowrap py-1 pr-2">{brl(r.revenue)}</td>
                  <td className="whitespace-nowrap py-1 font-bold">{brl(r.commission)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
