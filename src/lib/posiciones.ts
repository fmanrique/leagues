export const POSICIONES = ["Portero", "Defensa", "Medio", "Delantero"] as const;

/** "porteros", "DEFENSA", "medios"… (pegado desde Excel) → su posición, o "". */
export function leerPosicion(texto: string): string {
  const s = texto.trim().toLowerCase().replace(/(es|s)$/, "");
  return s ? POSICIONES.find((p) => p.toLowerCase() === s || p.toLowerCase() === texto.trim().toLowerCase()) ?? "" : "";
}
