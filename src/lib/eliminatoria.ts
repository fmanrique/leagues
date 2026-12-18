/**
 * Eliminatoria a partido único tras la fase de grupos: rondas, siembra y
 * textos. Funciones puras (sirven en servidor, cliente e imágenes).
 */

export type Ronda = "octavos" | "cuartos" | "semifinal" | "tercer_lugar" | "final";

/** Rondas del cuadro en orden, con su número de llaves. */
export const RONDAS = [
  { ronda: "octavos", llaves: 8, label: "Octavos de final", corto: "Octavos" },
  { ronda: "cuartos", llaves: 4, label: "Cuartos de final", corto: "Cuartos" },
  { ronda: "semifinal", llaves: 2, label: "Semifinal", corto: "Semifinal" },
  { ronda: "final", llaves: 1, label: "Final", corto: "Final" },
] as const;

const LABEL: Record<string, { label: string; corto: string }> = {
  ...Object.fromEntries(RONDAS.map((r) => [r.ronda, r])),
  tercer_lugar: { label: "Tercer lugar", corto: "3er lugar" },
};
export const nombreRonda = (ronda: string) => LABEL[ronda]?.label ?? ronda;

interface ConJornada { jornada: number; ronda?: string | null }
/** "J5", o la ronda si el partido es de eliminatoria. */
export const etiquetaJornada = (p: ConJornada) => (p.ronda ? LABEL[p.ronda]?.corto ?? p.ronda : `J${p.jornada}`);
/** "Jornada 5" o "Cuartos de final". */
export const etiquetaJornadaLarga = (p: ConJornada) => (p.ronda ? nombreRonda(p.ronda) : `Jornada ${p.jornada}`);
/** Etiqueta de una jornada completa (la final comparte fecha con el tercer lugar). */
export function etiquetaDeJornada(partidos: ConJornada[], jornada: number, larga = false): string {
  const de = partidos.filter((p) => p.jornada === jornada && p.ronda);
  const p = de.find((x) => x.ronda !== "tercer_lugar") ?? de[0] ?? { jornada };
  return larga ? etiquetaJornadaLarga(p) : etiquetaJornada(p);
}

interface ConMarcador { golesLocal: number | null; golesVisitante: number | null; penalesLocal?: number | null; penalesVisitante?: number | null }
/** Ganador de un partido (por goles o penales); null = empate o sin resultado. */
export function ladoGanador(p: ConMarcador): "local" | "visitante" | null {
  const l = p.golesLocal, v = p.golesVisitante;
  if (l == null || v == null) return null;
  if (l !== v) return l > v ? "local" : "visitante";
  if (p.penalesLocal == null || p.penalesVisitante == null || p.penalesLocal === p.penalesVisitante) return null;
  return p.penalesLocal > p.penalesVisitante ? "local" : "visitante";
}

/** "4-3" si el partido se definió en penales; si no, null. */
export const marcadorPenales = (p: { penalesLocal?: number | null; penalesVisitante?: number | null }) =>
  p.penalesLocal != null && p.penalesVisitante != null ? `${p.penalesLocal}-${p.penalesVisitante}` : null;

/** Ronda en la que empieza un cuadro de N clasificados (2 a 16); null si no cabe. */
export function rondasDe(clasificados: number) {
  if (clasificados < 2 || clasificados > 16) return null;
  const desde = RONDAS.findIndex((r) => r.llaves * 2 < clasificados);
  return RONDAS.slice(desde === -1 ? RONDAS.length - 1 : Math.max(0, desde - 1));
}

/** Llave y lado a donde pasa el ganador; null en la final. */
export function siguienteLlave(ronda: string, orden: number): { ronda: Ronda; orden: number; lado: "local" | "visitante" } | null {
  const i = RONDAS.findIndex((r) => r.ronda === ronda);
  if (i === -1 || i === RONDAS.length - 1) return null;
  return { ronda: RONDAS[i + 1].ronda, orden: Math.floor(orden / 2), lado: orden % 2 === 0 ? "local" : "visitante" };
}

/** Texto del lugar que aún no tiene equipo: "Ganador Cuartos 1". */
export function porDefinir(ronda: string, orden: number, lado: "local" | "visitante"): string {
  const n = orden * 2 + (lado === "local" ? 1 : 2);
  if (ronda === "tercer_lugar") return `Perdedor Semifinal ${n}`;
  const i = RONDAS.findIndex((r) => r.ronda === ronda);
  return i > 0 ? `Ganador ${RONDAS[i - 1].corto} ${n}` : "Por definir";
}

export interface Clasificable {
  equipoId: string; grupo: string | null; posicion: number; retirado: boolean; pj: number; pts: number; dif: number; gf: number;
}

/** Los primeros `porGrupo` de cada grupo (sin equipos dados de baja). */
export function clasificados<T extends Clasificable>(tabla: T[], porGrupo: number): T[] {
  return tabla.filter((r) => r.grupo && !r.retirado && r.posicion <= porGrupo);
}

/** Lugares del cuadro en orden de siembra: 1 contra el último, y 1 y 2 en mitades opuestas. */
function ordenSiembra(tam: number): number[] {
  let o = [1];
  while (o.length < tam) o = o.flatMap((s) => [s, o.length * 2 + 1 - s]);
  return o;
}

/**
 * Cruces iniciales: lista de lugares del cuadro (de dos en dos, cada par es
 * una llave); null = el rival pasa directo a la siguiente ronda.
 * - 2 por grupo y 2, 4 u 8 grupos: como en el Mundial (1A-2B, 1C-2D… y en la
 *   otra mitad 1B-2A, 1D-2C…): los del mismo grupo solo se ven en la final.
 * - Los demás: siembra por lugar en el grupo y rendimiento, evitando que dos
 *   equipos del mismo grupo se crucen de entrada. Los mejores pasan directo.
 */
export function armarCruces(clasif: Clasificable[]): (string | null)[] {
  const rondas = rondasDe(clasif.length);
  if (!rondas) return [];
  const tam = rondas[0].llaves * 2;
  const grupos = [...new Set(clasif.map((c) => c.grupo!))].sort();
  const en = (g: string, pos: number) => clasif.find((c) => c.grupo === g && c.posicion === pos)?.equipoId ?? null;

  if (clasif.length === tam && grupos.length * 2 === tam && grupos.length >= 2 &&
      grupos.every((g) => en(g, 1) && en(g, 2))) {
    const mitad = (a: 1 | 2, b: 1 | 2) =>
      Array.from({ length: grupos.length / 2 }, (_, i) => [en(grupos[i * 2], a), en(grupos[i * 2 + 1], b)]).flat();
    return [...mitad(1, 2), ...Array.from({ length: grupos.length / 2 }, (_, i) => [en(grupos[i * 2 + 1], 1), en(grupos[i * 2], 2)]).flat()];
  }

  const prom = (c: Clasificable, k: "pts" | "dif" | "gf") => (c.pj ? c[k] / c.pj : 0);
  const orden = [...clasif].sort((a, b) =>
    a.posicion - b.posicion || prom(b, "pts") - prom(a, "pts") || prom(b, "dif") - prom(a, "dif") || prom(b, "gf") - prom(a, "gf") || a.grupo!.localeCompare(b.grupo!));
  const lugares: (Clasificable | null)[] = ordenSiembra(tam).map((s) => orden[s - 1] ?? null);
  // Mismo grupo en la primera llave: se cambia el rival por otro del mismo
  // lugar (o, si no hay, por cualquiera) que no repita el problema
  const choca = (i: number) => {
    const a = lugares[i - (i % 2)], b = lugares[i - (i % 2) + 1];
    return a != null && b != null && a.grupo === b.grupo;
  };
  for (let i = 1; i < tam; i += 2) {
    if (!choca(i)) continue;
    const opciones = Array.from({ length: tam / 2 }, (_, k) => k * 2 + 1)
      .filter((j) => j !== i && lugares[j])
      .sort((x, y) => Math.abs(lugares[x]!.posicion - lugares[i]!.posicion) - Math.abs(lugares[y]!.posicion - lugares[i]!.posicion));
    for (const j of opciones) {
      [lugares[i], lugares[j]] = [lugares[j], lugares[i]];
      if (!choca(i) && !choca(j)) break;
      [lugares[i], lugares[j]] = [lugares[j], lugares[i]];
    }
  }
  return lugares.map((c) => c?.equipoId ?? null);
}

// ── Cuadro para mostrar (panel, sitio e imagen) ──────────────────────────────

export interface EquipoLlave { id: string; nombre: string; color: string; logoUrl: string | null; origen: string | null }
export interface Llave {
  id: string; ronda: Ronda; orden: number;
  partidoId: string | null;
  local: EquipoLlave | null; visitante: EquipoLlave | null;
  fecha: string | null; hora: string | null; cancha: string | null; canchaId: string | null; arbitroId: string | null;
  estado: string | null;
  golesLocal: number | null; golesVisitante: number | null;
  penalesLocal: number | null; penalesVisitante: number | null;
  ganador: "local" | "visitante" | null;
}

/** Columnas del cuadro: por ronda, sus lugares en orden (null = pasó directo). */
export function columnas(llaves: Llave[]) {
  return RONDAS.filter((r) => llaves.some((l) => l.ronda === r.ronda)).map((r) => ({
    ...r,
    lugares: Array.from({ length: r.llaves }, (_, i) => llaves.find((l) => l.ronda === r.ronda && l.orden === i) ?? null),
  }));
}

/** Campeón, subcampeón y tercer lugar (los que ya se conozcan). */
export function podio(llaves: Llave[]) {
  const final = llaves.find((l) => l.ronda === "final");
  const tercero = llaves.find((l) => l.ronda === "tercer_lugar");
  const otro = (g: "local" | "visitante") => (g === "local" ? "visitante" : "local") as "local" | "visitante";
  return {
    campeon: final?.ganador ? final[final.ganador] : null,
    subcampeon: final?.ganador ? final[otro(final.ganador)] : null,
    tercero: tercero?.ganador ? tercero[tercero.ganador] : null,
  };
}
