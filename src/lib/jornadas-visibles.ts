/**
 * "Solo jornadas terminadas y la actual" (opcional por torneo): qué partidos
 * se muestran en el sitio público. Función pura, sin base de datos.
 */
export interface PartidoJornada { jornada: number; fecha: string; estado: string; ronda?: string | null }

/**
 * Jornada actual: la última que ya se jugó en su mayoría si aún le faltan
 * partidos antes de que empiece la siguiente; si no, la siguiente. Así un
 * partido pospuesto o adelantado no mueve la jornada. Null = ya no hay futuras.
 */
export function jornadaActual(partidos: PartidoJornada[], hoy: string): number | null {
  const porJornada = new Map<number, PartidoJornada[]>();
  for (const p of partidos) {
    if (p.estado === "cancelado" || p.ronda) continue;
    porJornada.set(p.jornada, [...(porJornada.get(p.jornada) ?? []), p]);
  }
  const jornadas = [...porJornada.keys()].sort((a, b) => a - b);
  const porJugar = (j: number) =>
    porJornada.get(j)!.filter((p) => p.estado !== "finalizado" && p.fecha >= hoy).map((p) => p.fecha).sort();
  const empezada = (j: number) => {
    const ps = porJornada.get(j)!;
    return ps.filter((p) => p.estado === "finalizado" || p.fecha < hoy).length * 2 >= ps.length;
  };
  const base = jornadas.filter(empezada).at(-1);
  const siguiente = jornadas.find((j) => (base == null || j > base) && porJugar(j).length > 0);
  if (siguiente == null) return null;
  const pendientesBase = base == null ? [] : porJugar(base);
  return pendientesBase.length && pendientesBase[0] < porJugar(siguiente)[0] ? base! : siguiente;
}

/** Partidos visibles: hasta la jornada actual, lo ya jugado y lo adelantado a estas fechas. */
export function partidosVisibles<T extends PartidoJornada>(partidos: T[], hoy: string): T[] {
  const actual = jornadaActual(partidos, hoy);
  if (actual == null) return partidos;
  const corte = partidos
    .filter((p) => p.jornada === actual && !p.ronda && p.estado !== "cancelado" && p.estado !== "finalizado" && p.fecha >= hoy)
    .map((p) => p.fecha).sort()[0] ?? hoy;
  return partidos.filter((p) =>
    p.ronda || p.jornada <= actual || p.estado === "finalizado" || (p.estado !== "cancelado" && p.fecha <= corte));
}
