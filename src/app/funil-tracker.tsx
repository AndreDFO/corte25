"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { marcarFunil } from "@/lib/funil-client";

// Conta a 1ª visita da sessão, /comecar, /planos e cliques em links para o teste grátis (#gerar).
export default function FunilTracker() {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname.startsWith("/admin")) return;
    marcarFunil("visita");
    if (pathname === "/comecar") marcarFunil("comecar");
    if (pathname === "/planos") marcarFunil("planos");
    const alvo = document.getElementById("gerar");
    if (!alvo || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) {
        marcarFunil("viu_formulario");
        io.disconnect();
      }
    });
    io.observe(alvo);
    return () => io.disconnect();
  }, [pathname]);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest?.("a");
      if (a && (a.getAttribute("href") || "").includes("#gerar")) marcarFunil("clicou_testar");
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}
