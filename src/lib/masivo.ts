import { z } from "zod";

/** ids + acción de una acción masiva del panel. */
export function parseMasiva<A extends string>(formData: FormData, acciones: readonly [A, ...A[]]) {
  return z.object({
    accion: z.enum(acciones),
    ids: z.array(z.string().uuid()).min(1, "Selecciona al menos uno").max(1000, "Demasiados a la vez"),
  }).safeParse({ accion: formData.get("accion"), ids: formData.getAll("ids") });
}

/** Sustantivo con género para armar los mensajes ("jugador"/"jugadores", "cancha"/"canchas"). */
export interface Sustantivo { uno: string; varios: string; fem?: boolean }

const n_ = (n: number, s: Sustantivo) => `${n} ${n === 1 ? s.uno : s.varios}`;
const adj = (base: string, n: number, fem?: boolean) => `${base}${fem ? "a" : "o"}${n === 1 ? "" : "s"}`;

/** "3 árbitros activados (1 ya estaba activo)." */
export function mensajeActivo(s: Sustantivo, cambiaron: number, yaEstaban: number, activo: boolean) {
  const verbo = adj(activo ? "activad" : "desactivad", cambiaron, s.fem);
  const estado = adj(activo ? "activ" : "inactiv", yaEstaban, s.fem);
  return `${n_(cambiaron, s)} ${verbo}` +
    (yaEstaban ? ` (${yaEstaban} ya estaba${yaEstaban === 1 ? "" : "n"} ${estado})` : "") + ".";
}

/** "2 canchas eliminadas." */
export function mensajeEliminados(s: Sustantivo, n: number) {
  return `${n_(n, s)} ${adj("eliminad", n, s.fem)}.`;
}
