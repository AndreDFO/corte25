// Pixel da Meta (anúncios do Instagram/Facebook). Só dispara se o Pixel estiver carregado (META_PIXEL_ID no Railway).
type Fbq = (cmd: string, event: string, params?: Record<string, unknown>, opts?: Record<string, unknown>) => void;

export function trackPixel(event: string, params?: Record<string, unknown>, eventId?: string) {
  if (typeof window === "undefined") return;
  const fbq = (window as unknown as { fbq?: Fbq }).fbq;
  if (!fbq) return;
  try {
    fbq("track", event, params, eventId ? { eventID: eventId } : undefined);
  } catch {
    /* nunca atrapalha o site */
  }
}
