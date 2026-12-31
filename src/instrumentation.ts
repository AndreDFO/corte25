export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startSweeper } = await import("./lib/retention");
    startSweeper();
    // Instagram: publica os posts agendados que venceram (a cada 2 minutos).
    const { startInstagramPublisher } = await import("./lib/instagram");
    startInstagramPublisher();
    // E-mails de recuperação (1, 3 e 7 dias depois do cadastro, só para quem não comprou). Só envia com SMTP no Railway.
    const { startRecoveryEmails } = await import("./lib/emails");
    startRecoveryEmails();
    // Atendente do Instagram (comentários e DMs), só com ATENDENTE_IG=on.
    const { startAtendente } = await import("./lib/instagram-atendente");
    startAtendente();
    // Área Postagens: resumo do dia por e-mail e limpeza dos vídeos já postados.
    const { startAgenda } = await import("./lib/agenda");
    startAgenda();
    // Lotes que estavam no meio quando o servidor reiniciou: recomeça (ou devolve o saldo).
    const { resumeStuckJobs } = await import("./lib/engine");
    setTimeout(() => resumeStuckJobs().catch((e) => console.error("[retomar]", e)), 5000).unref?.();
  }
}
