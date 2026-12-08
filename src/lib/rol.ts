/**
 * Rol de juegos: un partido sin resultado (ni cancelado) cuya fecha ya pasó
 * se muestra con "Por confirmar" en vez de fecha y hora (hay que reprogramarlo).
 */
export const fechaPorConfirmar = (p: { fecha: string; estado: string }, hoy: string) =>
  p.estado !== "finalizado" && p.estado !== "cancelado" && p.fecha < hoy;
