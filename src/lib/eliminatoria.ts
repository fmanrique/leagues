/**
 * Eliminatoria a partido único (tras la fase de grupos o como torneo de
 * eliminación directa): rondas, siembra, cambio de cruces y textos. Funciones puras (sirven en servidor, cliente e imágenes).
 */

/** torneos.formato de un torneo que se juega todo en llave, sin tabla. */
export const FORMATO_DIRECTA = "eliminacion";
export const esDirecta = (torneo: { formato: string }) => torneo.formato === FORMATO_DIRECTA;
/** Equipos que caben en una llave de eliminación directa. */
export const MAX_DIRECTA = 32;

export type Ronda = "dieciseisavos" | "octavos" | "cuartos" | "semifinal" | "tercer_lugar" | "final";

/** Rondas del cuadro en orden, con su número de llaves. */
export const RONDAS = [
  { ronda: "dieciseisavos", llaves: 16, label: "Dieciseisavos de final", corto: "16avos" },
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

export const nombreCorto = (ronda: string) => LABEL[ronda]?.corto ?? ronda;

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

/** Ronda en la que empieza un cuadro de N equipos (2 a 32); null si no cabe. */
export function rondasDe(clasificados: number) {
  if (clasificados < 2 || clasificados > MAX_DIRECTA) return null;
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

/** Copia barajada (Fisher-Yates) para los sorteos. */
export function barajar<T>(lista: T[]): T[] {
  const mezcla = [...lista];
  for (let i = mezcla.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [mezcla[i], mezcla[j]] = [mezcla[j], mezcla[i]];
  }
  return mezcla;
}

/**
 * Cruces iniciales de una eliminación directa, con los equipos ya en orden (el
 * sorteo los baraja antes). Si no completan la llave, los primeros pasan directo.
 */
export function cruzarDirecta(ids: string[]): (string | null)[] {
  const rondas = rondasDe(ids.length);
  return rondas ? ordenSiembra(rondas[0].llaves * 2).map((s) => ids[s - 1] ?? null) : [];
}

/** Partidos de la ronda más cargada de una eliminación directa de n equipos. */
export function partidosPorRonda(n: number): number {
  const rondas = rondasDe(n);
  if (!rondas) return 0;
  return Math.max(n - rondas[0].llaves, rondas[1]?.llaves ?? 0);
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

// ── Cambiar los cruces ───────────────────────────────────────────────────────
//
// La llave se describe por los lugares de su primera ronda, de arriba a abajo:
// [a, b, c, d…] = a-b, c-d, y sus ganadores entre sí. Un cambio de cruces, en
// cualquier ronda, es un reacomodo de esos lugares: si en cuartos se quiere que
// el ganador de a-b juegue contra el de e-f, el bloque e-f cambia de lugar con
// c-d. Así el dibujo siempre coincide con quién avanza a dónde.

/** Lugar de la primera ronda; vacio = su rival pasa directo. */
interface Hoja { equipo: EquipoLlave | null; vacio: boolean }
type Lado = "local" | "visitante";
export interface Lugar { ronda: Ronda; orden: number; lado: Lado }

/** Ya se jugó o se está jugando: sus equipos no cambian. */
export const llaveJugada = (l: { estado: string | null }) => l.estado === "finalizado" || l.estado === "en_curso";

/** Lugares de la primera ronda, de arriba a abajo. */
function hojasDe(llaves: Llave[]): Hoja[] {
  const cols = columnas(llaves);
  return (cols[0]?.lugares ?? []).flatMap((l, k): Hoja[] => {
    if (l) return [{ equipo: l.local, vacio: false }, { equipo: l.visitante, vacio: false }];
    const sig = cols[1]?.lugares[Math.floor(k / 2)];
    return [{ equipo: sig?.[k % 2 === 0 ? "local" : "visitante"] ?? null, vacio: false }, { equipo: null, vacio: true }];
  });
}

/** Cruces de una llave que aún no se guarda (para enviarlos al servidor). */
export const crucesDe = (llaves: Llave[]) => hojasDe(llaves).map((h) => h.equipo?.id ?? null);

/** Llave sin horarios ni resultados, a partir de sus cruces iniciales. */
export function llaveDesdeCruces(cruces: (string | null)[], equipos: Map<string, EquipoLlave>, tercerLugar: boolean): Llave[] {
  const tam = cruces.length;
  const rondas = RONDAS.filter((r) => r.llaves * 2 <= tam);
  const vacia = (ronda: Ronda, orden: number): Llave => ({
    id: `${ronda}-${orden}`, ronda, orden, partidoId: null, local: null, visitante: null,
    fecha: null, hora: null, cancha: null, canchaId: null, arbitroId: null, estado: null,
    golesLocal: null, golesVisitante: null, penalesLocal: null, penalesVisitante: null, ganador: null,
  });
  const llaves = rondas.flatMap((r) => Array.from({ length: r.llaves }, (_, i) => vacia(r.ronda, i)));
  const equipo = (id: string | null) => (id ? equipos.get(id) ?? null : null);
  const out = llaves.filter((l) => {
    if (l.ronda !== rondas[0].ronda) return true;
    const a = cruces[l.orden * 2], b = cruces[l.orden * 2 + 1];
    if (a && b) { l.local = equipo(a); l.visitante = equipo(b); return true; }
    const sig = siguienteLlave(l.ronda, l.orden);
    const destino = sig && llaves.find((x) => x.ronda === sig.ronda && x.orden === sig.orden);
    if (destino) destino[sig.lado] = equipo(a ?? b);
    return false;
  });
  if (tercerLugar && out.filter((l) => l.ronda === "semifinal").length === 2) out.push(vacia("tercer_lugar", 0));
  return out;
}

/** Orden sin cambios para reacomodar(). */
export const ordenActual = (llaves: Llave[]) => hojasDe(llaves).map((_, i) => i);

/**
 * La llave con sus lugares en otro orden: orden[i] = lugar que tenía antes el
 * que ahora queda en i. Cada partido conserva su horario mientras sigan sus
 * mismos equipos; los demás toman el horario del lugar donde quedan. Regresa
 * un texto si el cambio toca un partido ya jugado.
 */
export function reacomodar(llaves: Llave[], orden: number[]): Llave[] | string {
  const cols = columnas(llaves);
  const previas = hojasDe(llaves);
  if (orden.length !== previas.length || new Set(orden).size !== orden.length ||
      orden.some((i) => !Number.isInteger(i) || i < 0 || i >= previas.length)) return "Los cruces no son válidos; recarga la página";
  const hojas = orden.map((i) => previas[i]);
  const JUGADO = "Uno de esos partidos ya se jugó: sus equipos no se pueden cambiar";
  const mismos = (a: Llave, b: { local: EquipoLlave | null; visitante: EquipoLlave | null }) =>
    a.local?.id === b.local?.id && a.visitante?.id === b.visitante?.id;

  const out: Llave[] = [];
  let anterior: (Llave | null)[] = [];
  for (const [r, col] of cols.entries()) {
    const tam = 2 ** (r + 1);
    const nuevas: (Llave | null | undefined)[] = col.lugares.map((_, k) => {
      const bloque = orden.slice(k * tam, (k + 1) * tam);
      const previo = Math.floor(bloque[0] / tam);
      if (r === 0 && hojas[k * 2].vacio && hojas[k * 2 + 1].vacio) return undefined;
      if (r === 0 && (hojas[k * 2].vacio || hojas[k * 2 + 1].vacio)) return null;
      return bloque.every((i) => Math.floor(i / tam) === previo) ? col.lugares[previo] ?? undefined : undefined;
    });
    if (r === 0 && hojas.some((h, i) => i % 2 === 0 && h.vacio && hojas[i + 1].vacio)) return "Hay una llave sin equipos";
    // Las que se deshicieron toman un horario libre: el de su mismo lugar si se puede
    const libres = col.lugares.filter((l): l is Llave => l != null && !nuevas.includes(l));
    if (libres.some(llaveJugada)) return JUGADO;
    for (const exacto of [true, false]) {
      for (const [k, n] of nuevas.entries()) {
        if (n !== undefined) continue;
        const i = exacto ? libres.findIndex((l) => l.orden === k) : 0;
        if (i !== -1 && libres.length) nuevas[k] = libres.splice(i, 1)[0];
      }
    }
    const ronda: (Llave | null)[] = [];
    for (const [k, base] of nuevas.entries()) {
      if (base === undefined) return "Los cruces no son válidos; recarga la página";
      if (base === null) { ronda.push(null); continue; }
      const lugar = (i: number): EquipoLlave | null => {
        if (r === 0) return hojas[i].equipo;
        const prev = anterior[i];
        if (prev) { const g = prev.ganador && prev[prev.ganador]; return g ? { ...g, origen: null } : null; }
        return hojas[i * 2].equipo ?? hojas[i * 2 + 1].equipo; // pasó directo
      };
      const equipos = { local: lugar(k * 2), visitante: lugar(k * 2 + 1) };
      if (llaveJugada(base) && !mismos(base, equipos)) return JUGADO;
      ronda.push({ ...base, orden: k, ...equipos });
    }
    out.push(...ronda.filter((l): l is Llave => l != null));
    anterior = ronda;
  }

  const tercero = llaves.find((l) => l.ronda === "tercer_lugar");
  if (tercero) {
    const perdedor = (i: number) => {
      const semi = out.find((l) => l.ronda === "semifinal" && l.orden === i);
      const e = semi?.ganador ? semi[semi.ganador === "local" ? "visitante" : "local"] : null;
      return e ? { ...e, origen: null } : null;
    };
    const equipos = { local: perdedor(0), visitante: perdedor(1) };
    if (llaveJugada(tercero) && !mismos(tercero, equipos)) return JUGADO;
    out.push({ ...tercero, ...equipos });
  }
  return out;
}

/** Lugares de la primera ronda que alimentan a este lugar: [inicio, cuántos]. */
function bloqueDe(llaves: Llave[], l: Lugar): [number, number] {
  const r = columnas(llaves).findIndex((c) => c.ronda === l.ronda);
  const tam = 2 ** r;
  return [(l.orden * 2 + (l.lado === "visitante" ? 1 : 0)) * tam, tam];
}

/** El equipo de este lugar entró directo a esta ronda (no viene de un partido). */
function pasoDirecto(llaves: Llave[], l: Lugar): boolean {
  const cols = columnas(llaves);
  return cols[1]?.ronda === l.ronda && cols[0].lugares[l.orden * 2 + (l.lado === "visitante" ? 1 : 0)] == null;
}

/** Orden que resulta de intercambiar dos lugares (para reacomodar). */
export function intercambio(llaves: Llave[], a: Lugar, b: Lugar): number[] {
  const orden = ordenActual(llaves);
  let [ia, n] = bloqueDe(llaves, a);
  let [ib, m] = bloqueDe(llaves, b);
  if (a.ronda !== b.ronda) {
    // Un equipo de la primera ronda por uno que pasa directo
    const hojas = hojasDe(llaves);
    if (n === 2) { ia += hojas[ia].vacio ? 1 : 0; n = 1; }
    if (m === 2) { ib += hojas[ib].vacio ? 1 : 0; m = 1; }
  }
  for (let i = 0; i < Math.min(n, m); i++) [orden[ia + i], orden[ib + i]] = [orden[ib + i], orden[ia + i]];
  return orden;
}

export const claveLugar = (l: Lugar) => `${l.ronda}|${l.orden}|${l.lado}`;

/** Quién ocupa un lugar: el equipo, o de qué partido saldrá. */
function textoLugar(llaves: Llave[], l: Lugar): string {
  const llave = llaves.find((x) => x.ronda === l.ronda && x.orden === l.orden);
  if (llave?.[l.lado]) return llave[l.lado]!.nombre;
  const i = RONDAS.findIndex((r) => r.ronda === l.ronda);
  const previa = llaves.find((x) => x.ronda === RONDAS[i - 1]?.ronda && x.orden === l.orden * 2 + (l.lado === "visitante" ? 1 : 0));
  return previa?.local && previa.visitante ? `Ganador ${previa.local.nombre} / ${previa.visitante.nombre}` : porDefinir(l.ronda, l.orden, l.lado);
}

/**
 * Con quién se puede cambiar cada lugar de una ronda: los demás lugares de esa
 * ronda y, en la primera, también los equipos que pasan directo. Vacío si la
 * ronda no tiene nada que cambiar (la final, o partidos ya jugados).
 */
export function opcionesCruce(llaves: Llave[], ronda: string): { clave: string; texto: string; directo: boolean }[] {
  const cols = columnas(llaves);
  const r = cols.findIndex((c) => c.ronda === ronda);
  if (r === -1) return [];
  const lugares = (i: number) => (cols[i]?.lugares ?? [])
    .filter((l): l is Llave => l != null && !llaveJugada(l))
    .flatMap((l) => (["local", "visitante"] as const).map((lado): Lugar => ({ ronda: l.ronda, orden: l.orden, lado })));
  const propios = r === cols.length - 1 && r > 0 ? [] : lugares(r);
  const directos = r === 0 ? lugares(1).filter((l) => pasoDirecto(llaves, l)) : [];
  const todos = [...propios.map((l) => ({ l, directo: false })), ...directos.map((l) => ({ l, directo: true }))];
  // Una sola llave por jugar: cambiar local y visitante no es otro cruce
  if (propios.length <= 2 && !directos.length) return [];
  return propios.length ? todos.map(({ l, directo }) => ({ clave: claveLugar(l), texto: textoLugar(llaves, l), directo })) : [];
}

/** Huella de la llave: si cambió desde que se abrió, no se guardan los cruces. */
export const firmaLlaves = (llaves: Llave[]) =>
  [...llaves].sort((a, b) => a.id.localeCompare(b.id))
    .map((l) => [l.id, l.ronda, l.orden, l.local?.id ?? "", l.visitante?.id ?? "", llaveJugada(l) ? 1 : 0, l.ganador ?? ""].join(",")).join(";");
