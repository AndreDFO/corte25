"use client";
import { useEffect, useState } from "react";
import { marcarFunil } from "@/lib/funil-client";

// Balões de guia na 1ª visita ao gerador (24/12): dizem o próximo passo, um de cada vez,
// apontando para o bloco certo. Somem com "pular" ou depois de gerar (localStorage).
const KEY = "corte25_guia_off";

export function useGuia() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- só lê o localStorage depois de montar
      setOn(localStorage.getItem(KEY) !== "1");
    } catch {
      /* sem localStorage: sem guia */
    }
  }, []);
  function off(motivo: "pulou" | "gerou") {
    setOn(false);
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
    if (motivo === "pulou") marcarFunil("guia_pulou");
  }
  return { on, off };
}

const COR = ["var(--color-brand-ink)", "var(--color-muted)", "var(--color-accent-ink)"];

export function GuiaBlocos({ n, mixed, onSkip }: { n: [number, number, number]; mixed: boolean; onSkip: () => void }) {
  const [h, b, c] = n;
  let col = -1;
  let passo = "";
  let texto = "";
  if (h === 0) {
    col = 0;
    passo = "1 de 4";
    texto = "Toque em ＋ Adicionar vídeo e escolha até 3 vídeos do COMEÇO: o gancho, que faz a pessoa parar de rolar.";
  } else if (b === 0) {
    col = 1;
    passo = "2 de 4";
    texto = "Agora o CORPO: até 3 vídeos mostrando o produto em uso.";
  } else if (c === 0) {
    col = 2;
    passo = "3 de 4";
    texto = "Por último, a CHAMADA: até 3 vídeos tipo “clica no carrinho e garante o seu”.";
  } else if (!mixed) {
    col = [h, b, c].indexOf(Math.min(h, b, c));
    passo = "Quase lá";
    texto = "Coloque mais 1 vídeo em algum bloco (precisa de 2 em pelo menos um).";
  } else {
    passo = "4 de 4";
    texto =
      h + b + c < 9
        ? "Já dá para gerar! Com 3 em cada bloco saem 25 vídeos. Quando quiser, role para baixo e toque em Gerar."
        : "Tudo pronto! Role para baixo e toque em Gerar.";
  }
  const color = col >= 0 ? COR[col] : "var(--color-accent-ink)";
  return (
    <div className="relative -mb-1 rounded-xl px-3 py-2 text-white shadow-lg" style={{ background: color }} role="status">
      <div className="flex items-start gap-2">
        <p className="flex-1 text-sm leading-snug">
          <b className="mr-1 rounded bg-white/25 px-1.5 py-0.5 text-[11px] font-black uppercase">{passo}</b>
          {texto}
        </p>
        <button type="button" onClick={onSkip} className="shrink-0 text-[11px] font-bold text-white/80 underline hover:text-white">
          pular guia
        </button>
      </div>
      {col >= 0 && (
        // Setinha apontando para a coluna do bloco (3 colunas iguais logo abaixo).
        <span
          aria-hidden
          className="absolute -bottom-2 h-4 w-4 -translate-x-1/2 rotate-45"
          style={{ left: `${(col * 2 + 1) * (100 / 6)}%`, background: color }}
        />
      )}
    </div>
  );
}

export function GuiaGerar() {
  return (
    <p className="-mb-1 animate-bounce text-center text-sm font-black text-accent-ink" role="status">
      👇 Toque aqui para gerar seus vídeos
    </p>
  );
}
