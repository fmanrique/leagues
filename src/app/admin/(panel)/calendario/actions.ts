"use server";
import { revalidatePath } from "next/cache";
import { and, count, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { db, tables as t } from "@/db";
import { requireLigaAdmin } from "@/lib/authz";
import { esDirecta, etiquetaJornada } from "@/lib/eliminatoria";

export type ActionState = { error?: string; ok?: boolean };

const schema = z.object({
  id: z.string().uuid(),
  jornada: z.coerce.number().int("Jornada inválida").min(1, "Jornada inválida").max(999, "Jornada inválida"),
  equipoLocalId: z.string().uuid("Equipo local requerido"),
  equipoVisitanteId: z.string().uuid("Equipo visitante requerido"),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora inválida"),
  canchaId: z.union([z.literal(""), z.string().uuid()]),
  arbitroId: z.union([z.literal(""), z.string().uuid()]),
  estado: z.enum(["programado", "en_curso", "suspendido", "cancelado", "finalizado"]),
  videoUrl: z.union([
    z.literal(""),
    z.string().trim().url("URL del video inválida").max(500, "URL del video demasiado larga"),
  ]),
});

export async function updatePartido(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId } = await requireLigaAdmin();
  const parsed = schema.safeParse({
    id: formData.get("id"),
    jornada: formData.get("jornada"),
    equipoLocalId: formData.get("equipoLocalId"),
    equipoVisitanteId: formData.get("equipoVisitanteId"),
    fecha: formData.get("fecha"),
    hora: formData.get("hora"),
    canchaId: formData.get("canchaId") ?? "",
    arbitroId: formData.get("arbitroId") ?? "",
    estado: formData.get("estado"),
    videoUrl: formData.get("videoUrl") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.equipoLocalId === d.equipoVisitanteId) {
    return { error: "Un equipo no puede jugar contra sí mismo" };
  }

  // El partido debe pertenecer a un torneo de la liga activa
  const partido = await db.query.partidos.findFirst({
    where: (p, { eq }) => eq(p.id, d.id),
    with: { torneo: { columns: { ligaId: true } } },
  });
  if (!partido || partido.torneo.ligaId !== ligaId) return { error: "Partido no encontrado" };

  const cambiaEquipos =
    d.equipoLocalId !== partido.equipoLocalId || d.equipoVisitanteId !== partido.equipoVisitanteId;
  // Eliminatoria: los cruces y la ronda salen del cuadro
  if (partido.ronda) {
    if (cambiaEquipos) return { error: "Los equipos de la eliminatoria salen de la llave. Cámbialos en Torneos, con “Cambiar cruces”" };
    if (d.jornada !== partido.jornada) return { error: "La ronda de un partido de eliminatoria no se puede cambiar" };
    if (d.estado === "cancelado") return { error: "Un partido de eliminatoria no se cancela: alguien debe avanzar. Si un equipo no se presenta, captura la ficha como ganado por default" };
  }
  let grupoNuevo = partido.grupo;
  if (cambiaEquipos) {
    // Los goles y tarjetas capturados referencian a los equipos del partido:
    // con historial, cambiar equipos dejaría la ficha y la tabla inconsistentes
    const [[{ n: goles }], [{ n: tarjetas }]] = await Promise.all([
      db.select({ n: count() }).from(t.goles).where(eq(t.goles.partidoId, d.id)),
      db.select({ n: count() }).from(t.tarjetas).where(eq(t.tarjetas.partidoId, d.id)),
    ]);
    if (partido.fichaCompletada || goles > 0 || tarjetas > 0) {
      return { error: "Este partido ya tiene ficha, goles o tarjetas capturadas; no se pueden cambiar los equipos" };
    }
    const inscritos = await db
      .select({ equipoId: t.torneoEquipos.equipoId, grupo: t.torneoEquipos.grupo })
      .from(t.torneoEquipos)
      .where(and(
        eq(t.torneoEquipos.torneoId, partido.torneoId),
        inArray(t.torneoEquipos.equipoId, [d.equipoLocalId, d.equipoVisitanteId])
      ));
    if (inscritos.length !== 2) return { error: "Ambos equipos deben estar inscritos en el torneo" };
    // Fase de grupos: el partido es entre equipos del mismo grupo
    if ((inscritos[0].grupo || inscritos[1].grupo) && inscritos[0].grupo !== inscritos[1].grupo) {
      return { error: "Los dos equipos deben ser del mismo grupo" };
    }
    grupoNuevo = inscritos[0].grupo ?? null;
  }
  // El resultado vive en la Ficha Arbitral: un finalizado no cambia de estado
  // aquí (pero sí puede corregir fecha/hora/cancha/árbitro y el video), y un
  // partido no finalizado no puede marcarse finalizado sin capturar la ficha
  if (partido.estado === "finalizado" && d.estado !== "finalizado") {
    return { error: "El resultado de un partido finalizado se maneja desde la Ficha Arbitral" };
  }
  if (partido.estado !== "finalizado" && d.estado === "finalizado") {
    return { error: "Para finalizar un partido captura su Ficha Arbitral" };
  }

  if (d.canchaId) {
    const c = await db.query.canchas.findFirst({
      where: (ca, { and, eq }) => and(eq(ca.id, d.canchaId), eq(ca.ligaId, ligaId)),
      columns: { id: true },
    });
    if (!c) return { error: "Cancha fuera de la liga" };
  }
  if (d.arbitroId) {
    const a = await db.query.arbitros.findFirst({
      where: (ar, { and, eq }) => and(eq(ar.id, d.arbitroId), eq(ar.ligaId, ligaId)),
      columns: { id: true },
    });
    if (!a) return { error: "Árbitro fuera de la liga" };
  }

  await db.update(t.partidos).set({
    jornada: d.jornada,
    equipoLocalId: d.equipoLocalId,
    equipoVisitanteId: d.equipoVisitanteId,
    grupo: grupoNuevo,
    fecha: d.fecha,
    hora: d.hora,
    canchaId: d.canchaId || null,
    arbitroId: d.arbitroId || null,
    estado: d.estado,
    videoUrl: d.videoUrl || null,
    updatedAt: new Date(),
  }).where(eq(t.partidos.id, d.id));

  revalidatePath("/admin/calendario");
  return { ok: true };
}

export type AgregarState = {
  error?: string;
  /** Choques de cancha o árbitro: se agrega solo si la liga lo confirma */
  aviso?: string;
  /** Jornada del partido agregado */
  jornada?: number;
};

const nuevoSchema = schema.omit({ id: true, estado: true, videoUrl: true }).extend({
  torneoId: z.string().uuid("Recarga la página e intenta de nuevo"),
});

const minutos = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

/**
 * Agrega un partido a mano, también con el torneo en curso y aunque los equipos
 * queden con distinto número de juegos. Es extra a las fechas garantizadas y se
 * conserva al generar o regenerar el calendario.
 */
export async function agregarPartido(_prev: AgregarState, formData: FormData): Promise<AgregarState> {
  const { ligaId } = await requireLigaAdmin();
  const parsed = nuevoSchema.safeParse({
    torneoId: formData.get("torneoId"),
    jornada: formData.get("jornada"),
    equipoLocalId: formData.get("equipoLocalId"),
    equipoVisitanteId: formData.get("equipoVisitanteId"),
    fecha: formData.get("fecha"),
    hora: formData.get("hora"),
    canchaId: formData.get("canchaId") ?? "",
    arbitroId: formData.get("arbitroId") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.equipoLocalId === d.equipoVisitanteId) return { error: "Un equipo no puede jugar contra sí mismo" };

  const torneo = await db.query.torneos.findFirst({
    where: (tr, { and, eq }) => and(eq(tr.id, d.torneoId), eq(tr.ligaId, ligaId)),
    columns: { id: true, estado: true, duracionPartido: true, formato: true },
    with: { equipos: { columns: { equipoId: true, grupo: true, retirado: true } } },
  });
  if (!torneo) return { error: "Torneo no encontrado" };
  if (["finalizado", "cancelado"].includes(torneo.estado)) {
    return { error: "El torneo ya terminó. Para agregar partidos, primero reábrelo" };
  }
  if (esDirecta(torneo)) return { error: "En eliminación directa los partidos salen de la llave" };
  const enEliminatoria = await db.query.eliminatoriaLlaves.findFirst({
    where: (l, { eq }) => eq(l.torneoId, torneo.id), columns: { id: true },
  });
  if (enEliminatoria) {
    return { error: "El torneo ya está en eliminatoria: un partido más cambiaría la tabla con la que se armó el cuadro" };
  }

  const local = torneo.equipos.find((e) => e.equipoId === d.equipoLocalId);
  const visitante = torneo.equipos.find((e) => e.equipoId === d.equipoVisitanteId);
  if (!local || !visitante) return { error: "Ambos equipos deben estar inscritos en el torneo" };
  if (local.retirado || visitante.retirado) return { error: "Uno de los equipos está dado de baja" };
  if ((local.grupo ?? null) !== (visitante.grupo ?? null)) return { error: "Los dos equipos deben ser del mismo grupo" };

  const [cancha, arbitro] = await Promise.all([
    d.canchaId ? db.query.canchas.findFirst({
      where: (c, { and, eq }) => and(eq(c.id, d.canchaId), eq(c.ligaId, ligaId)), columns: { nombre: true },
    }) : null,
    d.arbitroId ? db.query.arbitros.findFirst({
      where: (a, { and, eq }) => and(eq(a.id, d.arbitroId), eq(a.ligaId, ligaId)), columns: { nombre: true, apellido: true },
    }) : null,
  ]);
  if (cancha === undefined) return { error: "Cancha fuera de la liga" };
  if (arbitro === undefined) return { error: "Árbitro fuera de la liga" };

  // Choques con cualquier partido de la liga que se encime con este
  const delDia = await db
    .select({
      hora: t.partidos.hora, jornada: t.partidos.jornada, ronda: t.partidos.ronda,
      canchaId: t.partidos.canchaId, arbitroId: t.partidos.arbitroId,
      localId: t.partidos.equipoLocalId, visitanteId: t.partidos.equipoVisitanteId,
      torneo: t.torneos.nombre, duracion: t.torneos.duracionPartido,
    })
    .from(t.partidos)
    .innerJoin(t.torneos, eq(t.partidos.torneoId, t.torneos.id))
    .where(and(eq(t.torneos.ligaId, ligaId), eq(t.partidos.fecha, d.fecha), ne(t.partidos.estado, "cancelado")));
  const inicio = minutos(d.hora);
  const encimados = delDia.filter((p) => {
    const otro = minutos(p.hora);
    return inicio < otro + p.duracion && otro < inicio + torneo.duracionPartido;
  });
  const donde = (p: (typeof encimados)[number]) => `a las ${p.hora} (${p.torneo}, ${etiquetaJornada(p)})`;
  const equipos = [d.equipoLocalId, d.equipoVisitanteId];
  const delEquipo = encimados.filter((p) => equipos.includes(p.localId) || equipos.includes(p.visitanteId));
  const mismoEquipo = delEquipo.find((p) => p.hora === d.hora) ?? delEquipo[0];
  // A la misma hora es imposible; si solo se enciman unos minutos, decide la liga
  if (mismoEquipo?.hora === d.hora) return { error: `Uno de los equipos ya juega ese día ${donde(mismoEquipo)}. Elige otra hora` };
  const mismaCancha = d.canchaId ? encimados.find((p) => p.canchaId === d.canchaId) : undefined;
  const mismoArbitro = d.arbitroId ? encimados.find((p) => p.arbitroId === d.arbitroId) : undefined;
  const aviso = [
    mismoEquipo && `Uno de los equipos tiene otro partido ${donde(mismoEquipo)}.`,
    mismaCancha && `${cancha!.nombre} ya tiene partido ${donde(mismaCancha)}.`,
    mismoArbitro && `${`${arbitro!.nombre} ${arbitro!.apellido}`.trim()} ya pita ${donde(mismoArbitro)}.`,
  ].filter(Boolean).join(" ");
  // Se confirma el mismo aviso que se vio: si cambian los datos, se vuelve a revisar
  if (aviso && formData.get("confirmado") !== aviso) return { aviso };

  await db.transaction(async (tx) => {
    await tx.insert(t.partidos).values({
      torneoId: torneo.id,
      jornada: d.jornada,
      grupo: local.grupo ?? null,
      fecha: d.fecha,
      hora: d.hora,
      canchaId: d.canchaId || null,
      arbitroId: d.arbitroId || null,
      equipoLocalId: d.equipoLocalId,
      equipoVisitanteId: d.equipoVisitanteId,
      manual: true,
    });
    // Como al generar el calendario: con partidos, el torneo está en curso
    if (torneo.estado === "configuracion" || torneo.estado === "inscripciones") {
      await tx.update(t.torneos).set({ estado: "en_curso", updatedAt: new Date() }).where(eq(t.torneos.id, torneo.id));
    }
  });
  revalidatePath("/admin", "layout");
  return { jornada: d.jornada };
}

/** Elimina un partido agregado a mano que no se ha jugado. */
export async function deletePartido(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId } = await requireLigaAdmin();
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "Recarga la página e intenta de nuevo" };
  const partido = await db.query.partidos.findFirst({
    where: (p, { eq }) => eq(p.id, id.data),
    columns: { manual: true, estado: true, fichaCompletada: true },
    with: {
      torneo: { columns: { ligaId: true, estado: true } },
      goles: { columns: { id: true }, limit: 1 },
      tarjetas: { columns: { id: true }, limit: 1 },
    },
  });
  if (!partido || partido.torneo.ligaId !== ligaId) return { error: "Partido no encontrado" };
  if (!partido.manual) return { error: "Solo se eliminan los partidos agregados a mano; los demás se cancelan" };
  if (["finalizado", "cancelado"].includes(partido.torneo.estado)) return { error: "El torneo ya terminó" };
  if (partido.fichaCompletada || ["finalizado", "en_curso"].includes(partido.estado) || partido.goles.length || partido.tarjetas.length) {
    return { error: "Este partido ya se jugó o está en curso; no se puede eliminar" };
  }
  await db.delete(t.partidos).where(eq(t.partidos.id, id.data));
  revalidatePath("/admin", "layout");
  return { ok: true };
}
