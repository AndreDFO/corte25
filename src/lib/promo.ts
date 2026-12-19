// Campanha "compre e ganhe" (ideia do Andre, 18/12): cupom de vídeos de bônus em qualquer compra.
// O cupom GANHE25 foi criado no /admin (+25 vídeos, 1 uso por pessoa, até 31/01/2027).
// Para encerrar a faixa e o cupom preenchido sozinho, troque "until" por uma data passada
// (e tire o quadro da oferta de src/app/comecar/page.tsx).
export const PROMO = {
  code: "GANHE25",
  bonus: 25,
  until: "2027-01-31T23:59:59-03:00",
  untilLabel: "31/01",
};

export function promoActive(now = Date.now()) {
  return now < new Date(PROMO.until).getTime();
}
