import { Suspense } from "react";
import Link from "next/link";
import { isAdmin } from "@/lib/admin";
import { listLeads } from "@/lib/leads";
import { SMS_TEXT, smsReady, smsStatus } from "@/lib/sms";
import SmsPanel from "./sms-panel";

export const metadata = { title: "Contatos do teste grátis · Corte25", robots: { index: false } };

// Página só do dono (veja src/lib/admin.ts).

function fmtPhone(n: string) {
  const d = n.slice(2);
  return `(${d.slice(0, 2)}) ${d.slice(2, d.length - 4)}-${d.slice(-4)}`;
}

async function Contatos({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await isAdmin())) {
    const erro = (await searchParams).erro;
    return (
      <form method="post" action="/api/admin" className="mx-auto grid max-w-sm gap-3 px-5 py-16">
        <h1 className="text-2xl font-black tracking-tight">Contatos do teste grátis</h1>
        <p className="text-sm text-foreground/60">Página só do dono. Digite a senha que você colocou em ADMIN_KEY no Railway.</p>
        <input
          name="chave"
          type="password"
          required
          autoComplete="current-password"
          aria-label="Senha"
          placeholder="Senha"
          className="rounded-lg border border-foreground/15 bg-field px-3 py-2"
        />
        {erro && (
          <p className="text-sm font-semibold text-brand-ink">
            Senha não confere. Confira se é igual à do Railway (com 12 caracteres ou mais) e se o deploy já terminou.
          </p>
        )}
        <button className="rounded-xl bg-brand py-2.5 font-black text-on-brand hover:bg-brand-dark">Entrar</button>
      </form>
    );
  }
  const [all, sms] = await Promise.all([listLeads(), smsStatus()]);
  const sentSet = sms.sentSet;
  // Um por número, o mais recente primeiro.
  const seen = new Set<string>();
  const leads = all
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .filter((l) => (seen.has(l.whatsapp) ? false : (seen.add(l.whatsapp), true)));

  return (
    <div className="mx-auto grid max-w-3xl gap-3 px-4 py-6">
      <div>
        <Link href="/admin" className="mb-2 inline-block text-sm font-semibold underline">
          ← Voltar para a área do administrador
        </Link>
        <h1 className="text-2xl font-black tracking-tight">Contatos do teste grátis</h1>
        <p className="text-sm text-foreground/60">
          {leads.length} contato{leads.length === 1 ? "" : "s"}, o mais recente primeiro. Marque para quem mandar: o SMS sai em nome do Corte25, não pelo seu WhatsApp.
        </p>
      </div>
      {leads.length === 0 && <p className="text-foreground/60">Ninguém fez o teste grátis ainda.</p>}
      <SmsPanel
        text={SMS_TEXT}
        ready={smsReady()}
        contacts={leads.map((l) => ({
          n: l.whatsapp,
          phone: fmtPhone(l.whatsapp),
          info: `${new Date(l.createdAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })} · ${l.product}`,
          sent: sentSet.has(l.whatsapp),
        }))}
      />
    </div>
  );
}

export default function Page(props: PageProps<"/contatos">) {
  return (
    <Suspense fallback={<p className="p-10 text-center text-foreground/60">Carregando…</p>}>
      <Contatos searchParams={props.searchParams} />
    </Suspense>
  );
}
