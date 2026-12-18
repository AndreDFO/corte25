"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PROMO, promoActive } from "@/lib/promo";

// Faixa da campanha "compre e ganhe +25 vídeos" no topo do site (fora do admin).
// Decide no navegador (data e endereço), como a RefBanner, para não travar a página estática.
export default function PromoBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const ok = promoActive() && !location.pathname.startsWith("/admin");
    const t = setTimeout(() => setShow(ok), 0);
    return () => clearTimeout(t);
  }, []);
  if (!show) return null;
  return (
    <div className="bg-brand px-4 py-2 text-on-brand">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-sm font-semibold">
        <span>
          🎁 Até {PROMO.untilLabel}: compre qualquer pacote e ganhe <b>+{PROMO.bonus} vídeos</b> com o cupom <b>{PROMO.code}</b>
        </span>
        <Link href="/planos" className="rounded-lg bg-white/90 px-3 py-1 text-xs font-black text-accent-ink">
          Ver planos
        </Link>
      </div>
    </div>
  );
}
