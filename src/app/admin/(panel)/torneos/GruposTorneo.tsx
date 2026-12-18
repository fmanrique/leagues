
export const LETRAS_GRUPO = ["A", "B", "C", "D", "E", "F", "G", "H"];
/** Equipos que necesita cada grupo para guardar el torneo. */
export const MIN_POR_GRUPO = 3;

interface Equipo { id: string; nombre: string; colorLocal?: string }

/**
 * Reparte los equipos seleccionados en grupos: respeta lo que el admin ya
 * eligió y los que no tienen grupo (o quedaron fuera del rango) van al grupo
 * con menos equipos.
 */
export function repartirGrupos(ids: string[], num: number, elegidos: Record<string, string>): Record<string, string> {
  if (num < 2) return {};
  const letras = LETRAS_GRUPO.slice(0, num);
  const out: Record<string, string> = {};
  const tam = new Map(letras.map((l) => [l, 0]));
  for (const id of ids) {
    if (letras.includes(elegidos[id])) {
      out[id] = elegidos[id];
      tam.set(elegidos[id], tam.get(elegidos[id])! + 1);
    }
  }
  for (const id of ids) {
    if (out[id]) continue;
    const menor = letras.reduce((m, l) => (tam.get(l)! < tam.get(m)! ? l : m));
    out[id] = menor;
    tam.set(menor, tam.get(menor)! + 1);
  }
  return out;
}

/** Asignación final: equipos seleccionados por nombre, repartidos con repartirGrupos. */
export function asignacionEfectiva(
  equipos: Equipo[], seleccion: string[], num: number, elegidos: Record<string, string>
): Record<string, string> {
  const nombreDe = new Map(equipos.map((e) => [e.id, e.nombre]));
  const ordenados = [...seleccion].sort((a, b) => (nombreDe.get(a) ?? "").localeCompare(nombreDe.get(b) ?? ""));
  return repartirGrupos(ordenados, num, elegidos);
}
