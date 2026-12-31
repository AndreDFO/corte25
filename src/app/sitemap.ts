import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

// Páginas públicas que o Google deve mostrar.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE}/planos`, changeFrequency: "monthly", priority: 0.9 },
    { url: `${SITE}/afiliados`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE}/comecar`, changeFrequency: "monthly", priority: 0.9 },
    { url: `${SITE}/ganchos-tiktok-shop`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE}/como-usar`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE}/criadores`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE}/postagens`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE}/entrar`, changeFrequency: "monthly", priority: 0.3 },
  ];
}
