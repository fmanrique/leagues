"use server";
import { revalidatePath } from "next/cache";
import { and, count, eq, inArray, isNotNull, isNull, max, notInArray } from "drizzle-orm";
import { z } from "zod";
import { db, tables as t } from "@/db";
import { requireLigaAdmin } from "@/lib/authz";
import { CapacidadError, programarRondas } from "@/lib/calendario";
import { esDirecta, MAX_DIRECTA, RONDAS, rondasDe, siguienteLlave } from "@/lib/eliminatoria";
import { crearPartidoDeLlave, EliminatoriaError, guardarCruces } from "@/lib/eliminatoria-data";
import { computeStandings } from "@/lib/stats";
import { arbitrosOcupadosPorHorario } from "@/lib/torneo-slots";

export type ActionState = { error?: string; ok?: boolean };

const fechaSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Elige la fecha");

async function torneoAbierto(id: unknown, ligaId: string, estados = ["en_curso"]) {
  const uuid = z.string().uuid().safeParse(id);
  if (!uuid.success) return { error: "Recarga la página e intenta de nuevo" } as const;
  const torneo = await db.query.torneos.findFirst({
    where: (tr, { and: andOp, eq: eqOp }) => andOp(eqOp(tr.id, uuid.data), eqOp(tr.ligaId, ligaId)),
    with: { equipos: { with: { equipo: { columns: { horarioFijo: true } } } }, canchas: true, arbitros: true },
  });
  if (!torneo) return { error: "Torneo no encontrado" } as const;
  if (!estados.includes(torneo.estado)) return { error: "El torneo no está en curso" } as const;
  return { torneo } as const;
}

const armarSchema = z.object({
  porGrupo: z.coerce.number().int().min(1).max(8),
  tercerLugar: z.boolean(),
  fechaInicio: fechaSchema,
  cruces: z.array(z.string().uuid().nullable()).min(2).max(16),
});

/** Arma el cuadro con los clasificados, programa todas las rondas y crea los partidos ya definidos. */
export async function armarEliminatoria(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId } = await requireLigaAdmin();
  const res = await torneoAbierto(formData.get("torneoId"), ligaId);
  if ("error" in res) return { error: res.error };
  const { torneo } = res;
  let cruces: unknown = null;
  try { cruces = JSON.parse(String(formData.get("cruces") ?? "")); } catch { /* lo rechaza el schema */ }
  const parsed = armarSchema.safeParse({
    porGrupo: formData.get("porGrupo"), tercerLugar: formData.get("tercerLugar") === "on",
    fechaInicio: formData.get("fechaInicio"), cruces,
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;

  // Fase de grupos terminada
  const [[{ n: pendientes }], [{ ultima, ultimaFecha }]] = await Promise.all([
    db.select({ n: count() }).from(t.partidos).where(and(
      eq(t.partidos.torneoId, torneo.id), isNull(t.partidos.ronda), notInArray(t.partidos.estado, ["finalizado", "cancelado"]))),
    db.select({ ultima: max(t.partidos.jornada), ultimaFecha: max(t.partidos.fecha) }).from(t.partidos)
      .where(and(eq(t.partidos.torneoId, torneo.id), isNull(t.partidos.ronda), eq(t.partidos.estado, "finalizado"))),
  ]);
  if (ultima == null) return { error: "El torneo aún no tiene partidos jugados" };
  if (pendientes > 0) return { error: `Faltan ${pendientes} partidos de la fase de grupos por capturar` };
  if (d.fechaInicio < ultimaFecha!) return { error: "La eliminatoria no puede empezar antes del último partido de grupos" };

  // Cruces: cada grupo aporta los mismos equipos y todos siguen en el torneo
  const tabla = await computeStandings(torneo.id);
  const grupoDe = new Map(tabla.filter((r) => r.grupo && !r.retirado).map((r) => [r.equipoId, r]));
  const grupos = new Set(tabla.map((r) => r.grupo));
  if (grupos.size < 2 || grupos.has(null)) return { error: "La eliminatoria requiere un torneo con fase de grupos" };
  const ids = d.cruces.filter((x): x is string => x != null);
  const rondas = rondasDe(grupos.size * d.porGrupo);
  if (!rondas) return { error: "La eliminatoria admite de 2 a 16 clasificados" };
  if (d.cruces.length !== rondas[0].llaves * 2 || new Set(ids).size !== ids.length || ids.some((id) => !grupoDe.has(id))) {
    return { error: "Los cruces no son válidos; revisa que ningún equipo esté repetido" };
  }
  const fuera = [...grupos].find((g) => ids.filter((id) => grupoDe.get(id)!.grupo === g).length !== d.porGrupo);
  if (fuera) return { error: `Del grupo ${fuera} deben pasar ${d.porGrupo}` };
  for (let i = 0; i < d.cruces.length; i += 2) if (!d.cruces[i] && !d.cruces[i + 1]) return { error: "Hay una llave sin equipos" };

  return crearLlaves(torneo, ligaId, {
    cruces: d.cruces, tercerLugar: d.tercerLugar, fechaInicio: d.fechaInicio, jornadaInicio: ultima + 1,
    origen: (id) => `${grupoDe.get(id)!.posicion}${grupoDe.get(id)!.grupo}`,
  });
}

const directaSchema = z.object({
  tercerLugar: z.boolean(),
  fechaInicio: fechaSchema,
  cruces: z.array(z.string().uuid().nullable()).min(2, "Agrega al menos 2 equipos al torneo").max(MAX_DIRECTA),
});

/** Torneo de eliminación directa: crea la llave completa con los cruces elegidos. */
export async function armarLlaveDirecta(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId } = await requireLigaAdmin();
  const res = await torneoAbierto(formData.get("torneoId"), ligaId, ["configuracion", "inscripciones", "en_curso"]);
  if ("error" in res) return { error: res.error };
  const { torneo } = res;
  if (!esDirecta(torneo)) return { error: "Este torneo no es de eliminación directa" };
  let cruces: unknown = null;
  try { cruces = JSON.parse(String(formData.get("cruces") ?? "")); } catch { /* lo rechaza el schema */ }
  const parsed = directaSchema.safeParse({ tercerLugar: formData.get("tercerLugar") === "on", fechaInicio: formData.get("fechaInicio"), cruces });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;

  const vigentes = new Set(torneo.equipos.filter((e) => !e.retirado).map((e) => e.equipoId));
  const ids = d.cruces.filter((x): x is string => x != null);
  const rondas = rondasDe(vigentes.size);
  if (!rondas) return { error: `La eliminación directa admite de 2 a ${MAX_DIRECTA} equipos; este torneo tiene ${vigentes.size}` };
  if (ids.length !== vigentes.size || new Set(ids).size !== ids.length || ids.some((id) => !vigentes.has(id)) || d.cruces.length !== rondas[0].llaves * 2) {
    return { error: "Los equipos del torneo cambiaron; recarga la página para volver a sortear" };
  }
  for (let i = 0; i < d.cruces.length; i += 2) if (!d.cruces[i] && !d.cruces[i + 1]) return { error: "Hay una llave sin equipos" };
  const [{ n: otros }] = await db.select({ n: count() }).from(t.partidos).where(eq(t.partidos.torneoId, torneo.id));
  if (otros > 0) return { error: "El torneo ya tiene partidos; no se puede armar la llave" };

  return crearLlaves(torneo, ligaId, { cruces: d.cruces, tercerLugar: d.tercerLugar, fechaInicio: d.fechaInicio, jornadaInicio: 1, origen: () => null });
}

type TorneoAbierto = Extract<Awaited<ReturnType<typeof torneoAbierto>>, { torneo: unknown }>["torneo"];

/** Programa todas las rondas, guarda la llave y crea los partidos que ya tienen equipos. */
async function crearLlaves(torneo: TorneoAbierto, ligaId: string, d: {
  cruces: (string | null)[]; tercerLugar: boolean; fechaInicio: string; jornadaInicio: number;
  /** Lugar con el que clasificó cada equipo ("1A") */
  origen: (equipoId: string) => string | null;
}): Promise<ActionState> {
  const rondas = RONDAS.filter((r) => r.llaves * 2 <= d.cruces.length);
  // Llaves de cada ronda; quien no tiene rival entra directo a la siguiente
  interface Nueva { ronda: string; orden: number; local: string | null; visitante: string | null; origenLocal: string | null; origenVisitante: string | null }
  const origen = (id: string | null) => (id ? d.origen(id) : null);
  const porRonda: Nueva[][] = rondas.map((r) => Array.from({ length: r.llaves }, (_, orden) => ({
    ronda: r.ronda, orden, local: null, visitante: null, origenLocal: null, origenVisitante: null })));
  porRonda[0] = porRonda[0].flatMap((l) => {
    const local = d.cruces[l.orden * 2], visitante = d.cruces[l.orden * 2 + 1];
    if (local && visitante) return [{ ...l, local, visitante, origenLocal: origen(local), origenVisitante: origen(visitante) }];
    const directo = local ?? visitante, sig = siguienteLlave(l.ronda, l.orden)!;
    const destino = porRonda[1][sig.orden];
    if (sig.lado === "local") { destino.local = directo; destino.origenLocal = origen(directo); }
    else { destino.visitante = directo; destino.origenVisitante = origen(directo); }
    return [];
  });
  // El tercer lugar enfrenta a los dos perdedores de semifinal: con 3
  // clasificados hay una sola semifinal (el otro pasa directo) y no se juega
  const semifinales = porRonda.flat().filter((l) => l.ronda === "semifinal").length;
  if (d.tercerLugar && rondas.length >= 2 && semifinales === 2) {
    porRonda.at(-1)!.unshift({ ronda: "tercer_lugar", orden: 0, local: null, visitante: null, origenLocal: null, origenVisitante: null });
  }

  let horarios;
  try {
    horarios = programarRondas(
      porRonda.map((r) => r.map((l) => ({ local: l.local ?? `${l.ronda}-${l.orden}-l`, visitante: l.visitante ?? `${l.ronda}-${l.orden}-v` }))),
      {
        canchaIds: torneo.canchas.map((c) => c.canchaId), arbitroIds: torneo.arbitros.map((a) => a.arbitroId),
        diasJuego: torneo.diasJuego, horarios: torneo.horarios, horariosPorCancha: torneo.horariosPorCancha,
        duracionPartido: torneo.duracionPartido, descansoEntrePartidos: torneo.descansoEntrePartidos,
        horariosFijos: Object.fromEntries(torneo.equipos.filter((e) => e.equipo.horarioFijo).map((e) => [e.equipoId, e.equipo.horarioFijo!])),
        arbitrosOcupados: await arbitrosOcupadosPorHorario(ligaId, torneo.id),
      },
      d.fechaInicio, d.jornadaInicio);
  } catch (e) {
    if (e instanceof CapacidadError) return { error: e.message };
    throw e;
  }

  const armada = await db.transaction(async (tx) => {
    // Bloquea el torneo: dos personas armando a la vez
    await tx.update(t.torneos).set({ updatedAt: new Date() }).where(eq(t.torneos.id, torneo.id));
    const [ya] = await tx.select({ id: t.eliminatoriaLlaves.id }).from(t.eliminatoriaLlaves).where(eq(t.eliminatoriaLlaves.torneoId, torneo.id)).limit(1);
    if (ya) return false;
    const creadas = await tx.insert(t.eliminatoriaLlaves).values(porRonda.flat().map((l, i) => ({
      torneoId: torneo.id, ronda: l.ronda, orden: l.orden, jornada: horarios[i].jornada,
      equipoLocalId: l.local, equipoVisitanteId: l.visitante, origenLocal: l.origenLocal, origenVisitante: l.origenVisitante,
      fecha: horarios[i].fecha, hora: horarios[i].hora, canchaId: horarios[i].canchaId, arbitroId: horarios[i].arbitroId,
    }))).returning({ id: t.eliminatoriaLlaves.id });
    for (const l of creadas) await crearPartidoDeLlave(tx, l.id);
    // Como al generar el calendario: con partidos, el torneo está en curso
    if (torneo.estado !== "en_curso") await tx.update(t.torneos).set({ estado: "en_curso" }).where(eq(t.torneos.id, torneo.id));
    return true;
  });
  if (!armada) return { error: "Este torneo ya tiene su eliminatoria" };
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** Borra el cuadro y sus partidos, solo si ninguno se ha jugado. */
export async function deshacerEliminatoria(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId } = await requireLigaAdmin();
  const res = await torneoAbierto(formData.get("torneoId"), ligaId);
  if ("error" in res) return { error: res.error };
  const { torneo } = res;
  const error = await db.transaction(async (tx) => {
    await tx.update(t.torneos).set({ updatedAt: new Date() }).where(eq(t.torneos.id, torneo.id));
    const [{ n }] = await tx.select({ n: count() }).from(t.partidos).where(and(
      eq(t.partidos.torneoId, torneo.id), isNotNull(t.partidos.ronda), inArray(t.partidos.estado, ["finalizado", "en_curso"])));
    if (n > 0) return "La llave ya tiene partidos jugados: no se puede volver a armar";
    await tx.delete(t.eliminatoriaLlaves).where(eq(t.eliminatoriaLlaves.torneoId, torneo.id));
    await tx.delete(t.partidos).where(and(eq(t.partidos.torneoId, torneo.id), isNotNull(t.partidos.ronda)));
    return null;
  });
  if (error) return { error };
  revalidatePath("/admin", "layout");
  return { ok: true };
}

const llaveSchema = z.object({
  llaveId: z.string().uuid("Recarga la página e intenta de nuevo"),
  fecha: fechaSchema,
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora inválida"),
  canchaId: z.union([z.literal(""), z.string().uuid()]),
  arbitroId: z.union([z.literal(""), z.string().uuid()]),
});

/** Fecha, hora, cancha y árbitro de una llave, aunque aún no tenga equipos. */
export async function programarLlave(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId } = await requireLigaAdmin();
  const res = await torneoAbierto(formData.get("torneoId"), ligaId);
  if ("error" in res) return { error: res.error };
  const parsed = llaveSchema.safeParse({
    llaveId: formData.get("llaveId"), fecha: formData.get("fecha"), hora: formData.get("hora"),
    canchaId: formData.get("canchaId") ?? "", arbitroId: formData.get("arbitroId") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { llaveId, canchaId, arbitroId, fecha, hora } = parsed.data;
  if (canchaId && !(await db.query.canchas.findFirst({ where: (c, { and: a, eq: e }) => a(e(c.id, canchaId), e(c.ligaId, ligaId)), columns: { id: true } }))) return { error: "Cancha fuera de la liga" };
  if (arbitroId && !(await db.query.arbitros.findFirst({ where: (x, { and: a, eq: e }) => a(e(x.id, arbitroId), e(x.ligaId, ligaId)), columns: { id: true } }))) return { error: "Árbitro fuera de la liga" };
  const valores = { fecha, hora, canchaId: canchaId || null, arbitroId: arbitroId || null };

  const listo = await db.transaction(async (tx) => {
    const [l] = await tx.update(t.eliminatoriaLlaves).set(valores)
      .where(and(eq(t.eliminatoriaLlaves.id, llaveId), eq(t.eliminatoriaLlaves.torneoId, res.torneo.id)))
      .returning({ partidoId: t.eliminatoriaLlaves.partidoId });
    if (!l) return false;
    if (l.partidoId) await tx.update(t.partidos).set({ ...valores, updatedAt: new Date() }).where(eq(t.partidos.id, l.partidoId));
    await tx.update(t.torneos).set({ updatedAt: new Date() }).where(eq(t.torneos.id, res.torneo.id));
    return true;
  });
  if (!listo) return { error: "Esta llave ya no existe; recarga la página" };
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** Cambia quién se enfrenta con quién, en cualquier ronda sin jugar. */
export async function cambiarCruces(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId } = await requireLigaAdmin();
  const res = await torneoAbierto(formData.get("torneoId"), ligaId);
  if ("error" in res) return { error: res.error };
  let crudo: unknown = null;
  try { crudo = JSON.parse(String(formData.get("orden") ?? "")); } catch { /* lo rechaza el schema */ }
  const orden = z.array(z.number().int().min(0).max(MAX_DIRECTA - 1)).min(2).max(MAX_DIRECTA).safeParse(crudo);
  if (!orden.success) return { error: "Los cruces no son válidos; recarga la página" };
  try {
    await db.transaction(async (tx) => {
      await guardarCruces(tx, res.torneo.id, orden.data, String(formData.get("firma") ?? ""));
      await tx.update(t.torneos).set({ updatedAt: new Date() }).where(eq(t.torneos.id, res.torneo.id));
    });
  } catch (e) {
    if (e instanceof EliminatoriaError) return { error: e.message };
    throw e;
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}
