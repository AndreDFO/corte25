"use client";
import { trackPixel } from "./meta-pixel";

// Passos que mostram interesse de verdade: viram o evento "Lead" do Pixel (uma vez por sessão),
// para o anúncio otimizar para quem clica em testar ou ver o exemplo, e não só para quem abre a página (25/12).
const INTERESSE = new Set(["clicou_testar", "demo_clicou", "primeiro_clipe", "ganchos_gerou"]);
// Marca um passo do funil uma vez por sessão do navegador (não conta recarregar a página).
export function marcarFunil(passo: string) {
  if (typeof window === "undefined") return;
  try {
    const k = `corte25_funil_${passo}`;
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
    if (INTERESSE.has(passo) && !sessionStorage.getItem("corte25_lead")) {
      sessionStorage.setItem("corte25_lead", "1");
      trackPixel("Lead", { content_name: passo });
    }
    let origem = sessionStorage.getItem("corte25_origem");
    if (!origem) {
      const q = new URLSearchParams(location.search);
      const ref = document.referrer;
      origem =
        q.get("utm_source") ||
        (q.get("fbclid") ? "meta" : "") ||
        (/google\./.test(ref) ? "google" : /instagram\./.test(ref) ? "instagram" : /facebook\./.test(ref) ? "facebook" : /tiktok\./.test(ref) ? "tiktok" : "") ||
        (q.get("ref") ? "afiliado" : "direto");
      sessionStorage.setItem("corte25_origem", origem);
    }
    const body = JSON.stringify({ passo, origem });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/funil", new Blob([body], { type: "application/json" }));
    else fetch("/api/funil", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true });
  } catch {
    /* nunca atrapalha o site */
  }
}
