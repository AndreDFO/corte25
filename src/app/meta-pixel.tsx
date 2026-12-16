"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

// Carrega o Pixel da Meta só quando META_PIXEL_ID está configurado e conta uma visita a cada troca de página.
export default function MetaPixel() {
  const pathname = usePathname();
  const ready = useRef(false);

  useEffect(() => {
    let cancel = false;
    fetch("/api/pixel")
      .then((r) => r.json())
      .then(({ id }: { id: string | null }) => {
        if (cancel || !id) return;
        const w = window as unknown as { fbq?: ((...a: unknown[]) => void) & { queue?: unknown[]; callMethod?: (...a: unknown[]) => void; loaded?: boolean; version?: string; push?: unknown }; _fbq?: unknown };
        if (!w.fbq) {
          const f = function (...args: unknown[]) {
            if (f.callMethod) f.callMethod(...args);
            else f.queue!.push(args);
          } as ((...a: unknown[]) => void) & { queue?: unknown[]; callMethod?: (...a: unknown[]) => void; loaded?: boolean; version?: string; push?: unknown };
          f.queue = [];
          f.push = f;
          f.loaded = true;
          f.version = "2.0";
          w.fbq = f;
          w._fbq = f;
          const s = document.createElement("script");
          s.async = true;
          s.src = "https://connect.facebook.net/en_US/fbevents.js";
          document.head.appendChild(s);
        }
        w.fbq!("init", id);
        w.fbq!("track", "PageView");
        ready.current = true;
      })
      .catch(() => {});
    return () => {
      cancel = true;
    };
  }, []);

  // Navegação interna do Next: conta como nova visita.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (ready.current) (window as unknown as { fbq?: (...a: unknown[]) => void }).fbq?.("track", "PageView");
  }, [pathname]);

  return null;
}
