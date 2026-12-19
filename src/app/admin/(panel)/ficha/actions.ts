"use server";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, tables as t } from "@/db";
import { requirePanelUser } from "@/lib/authz";
import { emitirNotificacion } from "@/lib/notificaciones";
import { POSICIONES } from "@/lib/posiciones";
import { sumarAPlantilla } from "@/lib/plantilla-torneo";
import { avanzarEliminatoria, EliminatoriaError } from "@/lib/eliminatoria-data";

export type ActionState = { error?: string; ok?: boolean };

// Goles: se capturan por jugador con su CANTIDAD (no por minuto); en la base
// se expanden a un renglón por gol para que goleo y marcadores cuadren igual
const golSchema = z.object({
  jugadorId: z.string().uuid("Falta elegir el jugador de un gol"),
  equipoId: z.string().uuid("Falta el equipo de un gol"),
  cantidad: z.coerce.number().int("Cantidad de goles inválida")
    .min(1, "La cantidad de goles mínima es 1").max(30, "Cantidad de goles fuera de rango (máximo 30)"),
});

const tarjetaSchema = z.object({
  jugadorId: z.string().uuid("Falta elegir el jugador de una tarjeta"),
  equipoId: z.string().uuid("Falta el equipo de una tarjeta"),
  minuto: z.coerce.number().int("Minuto inválido").min(0, "El minuto no puede ser negativo").max(150, "Minuto fuera de rango (máximo 150)"),
  tipo: z.enum(["amarilla", "roja"]),
});

// Triunfo por default (retiro/no presentación del rival): el marcador lo
// define la liga (1-0, 2-0, 3-0…). Cada gol puede llevar goleador o no: los
// goles sin goleador cuentan al marcador y a la tabla, pero no al goleo.
const MAX_GOLES_DEFAULT = 30;

const fichaSchema = z.object({
  partidoId: z.string().uuid(),
  goles: z.array(golSchema).max(60, "La ficha admite máximo 60 renglones de goles"),
  tarjetas: z.array(tarjetaSchema).max(60, "La ficha admite máximo 60 tarjetas"),
  observaciones: z.string().trim().max(2000, "Las observaciones admiten máximo 2000 caracteres"),
  // Triunfo por default: ganador y sus goles (el perdedor queda en 0)
  porDefault: z.enum(["local", "visitante"]).nullish(),
  golesDefault: z.coerce.number().int("Marcador por default inválido")
    .min(1, "El marcador por default es de al menos 1-0")
    .max(MAX_GOLES_DEFAULT, `El marcador por default admite máximo ${MAX_GOLES_DEFAULT} goles`)
    .nullish(),
  // Eliminatoria con empate: penales
  penales: z.object({
    local: z.coerce.number().int("Penales inválidos").min(0, "Penales inválidos").max(50, "Penales fuera de rango"),
    visitante: z.coerce.number().int("Penales inválidos").min(0, "Penales inválidos").max(50, "Penales fuera de rango"),
  }).nullish(),
});

export async function guardarFicha(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user, ligaId } = await requirePanelUser();
  if (user.rol === "admin_equipo") return { error: "Sin permiso para capturar fichas" };

  let payload: unknown;
  try {
    payload = JSON.parse(String(formData.get("payload") ?? ""));
  } catch {
    return { error: "No se pudo leer la ficha enviada; recarga la página e intenta de nuevo" };
  }
  const parsed = fichaSchema.safeParse(payload);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.goles.reduce((acc, g) => acc + g.cantidad, 0) > 60) {
    return { error: "La ficha admite máximo 60 goles en total" };
  }
  // En un triunfo por default no hay tarjetas (el partido no se jugó), pero
  // los goles del ganador sí se capturan
  if (d.porDefault) {
    d.tarjetas = [];
  }

  const partido = await db.query.partidos.findFirst({
    where: (p, { eq }) => eq(p.id, d.partidoId),
    with: { torneo: { columns: { ligaId: true, estado: true } } },
  });
  if (!partido || partido.torneo.ligaId !== ligaId) return { error: "Partido no encontrado" };
  // Torneo terminado = historial: para corregir sus fichas, la liga primero lo reabre
  if (["finalizado", "cancelado"].includes(partido.torneo.estado) && user.rol !== "superadmin") {
    return { error: "El torneo ya terminó: sus fichas solo se pueden consultar. Para corregirlas, reabre el torneo desde Historial o Torneos" };
  }
  if (user.rol === "arbitro" && partido.arbitroId !== user.arbitroId) {
    return { error: "Solo puedes capturar tus partidos asignados" };
  }
  if (partido.estado === "cancelado") return { error: "El partido está cancelado" };

  const equiposDelPartido = [partido.equipoLocalId, partido.equipoVisitanteId];
  const eventos = [...d.goles, ...d.tarjetas];
  if (eventos.some((e) => !equiposDelPartido.includes(e.equipoId))) {
    return { error: "Hay un gol o tarjeta asignado a un equipo que no juega este partido" };
  }
  const jugadorIds = [...new Set(eventos.map((e) => e.jugadorId))];
  if (jugadorIds.length) {
    // Un evento es válido si el jugador pertenece HOY al equipo indicado, o si
    // ya estaba registrado así en la ficha existente de este partido (permite
    // re-editar fichas viejas aunque el jugador haya cambiado de equipo).
    // También vale si está en la plantilla guardada del torneo (torneo reabierto)
    const [jugadores, golesPrevios, tarjetasPrevias, enPlantilla] = await Promise.all([
      db.query.jugadores.findMany({
        where: (j, { inArray: inArr }) => inArr(j.id, jugadorIds),
        columns: { id: true, equipoId: true },
      }),
      db.query.goles.findMany({
        where: (g, { eq }) => eq(g.partidoId, d.partidoId),
        columns: { jugadorId: true, equipoId: true },
      }),
      db.query.tarjetas.findMany({
        where: (c, { eq }) => eq(c.partidoId, d.partidoId),
        columns: { jugadorId: true, equipoId: true },
      }),
      db.select({ jugadorId: t.torneoJugadores.jugadorId, equipoId: t.torneoJugadores.equipoId })
        .from(t.torneoJugadores)
        .where(and(eq(t.torneoJugadores.torneoId, partido.torneoId), inArray(t.torneoJugadores.jugadorId, jugadorIds))),
    ]);
    const equipoDe = new Map(jugadores.map((j) => [j.id, j.equipoId]));
    const historicos = new Set(
      [...golesPrevios, ...tarjetasPrevias, ...enPlantilla].map((x) => `${x.jugadorId}|${x.equipoId}`)
    );
    for (const e of eventos) {
      const actual = equipoDe.get(e.jugadorId) === e.equipoId;
      const historico = historicos.has(`${e.jugadorId}|${e.equipoId}`);
      if (!actual && !historico) {
        return { error: "Uno de los jugadores elegidos no pertenece al equipo indicado en la ficha" };
      }
    }
  }

  const suma = (equipoId: string) =>
    d.goles.filter((g) => g.equipoId === equipoId).reduce((acc, g) => acc + g.cantidad, 0);
  let golesLocal = suma(partido.equipoLocalId);
  let golesVisitante = suma(partido.equipoVisitanteId);
  if (d.porDefault) {
    const n = d.golesDefault;
    if (!n) return { error: "Escribe el marcador del triunfo por default" };
    const ganadorId = d.porDefault === "local" ? partido.equipoLocalId : partido.equipoVisitanteId;
    const perdedorId = d.porDefault === "local" ? partido.equipoVisitanteId : partido.equipoLocalId;
    if (suma(perdedorId) !== 0) return { error: "En un triunfo por default el equipo que perdió no lleva goles" };
    if (suma(ganadorId) > n) {
      return { error: `Hay más goleadores (${suma(ganadorId)}) que goles en el marcador por default (${n}-0)` };
    }
    golesLocal = d.porDefault === "local" ? n : 0;
    golesVisitante = d.porDefault === "visitante" ? n : 0;
  }
  // En eliminatoria alguien avanza: el empate se define en penales
  const penales = partido.ronda && golesLocal === golesVisitante ? d.penales ?? null : null;
  if (partido.ronda && golesLocal === golesVisitante) {
    if (!penales) return { error: "Partido de eliminatoria empatado: captura los penales" };
    if (penales.local === penales.visitante) return { error: "Los penales no pueden quedar empatados" };
  }
  const observaciones = d.porDefault
    ? `Partido ganado por default (${Math.max(golesLocal, golesVisitante)}-0).${d.observaciones ? ` ${d.observaciones}` : ""}`
    : d.observaciones;

  try {
  await db.transaction(async (tx) => {
    await tx.delete(t.goles).where(eq(t.goles.partidoId, partido.id));
    await tx.delete(t.tarjetas).where(eq(t.tarjetas.partidoId, partido.id));
    if (d.goles.length) {
      // Un renglón en la base por cada gol de la cantidad capturada
      await tx.insert(t.goles).values(d.goles.flatMap((g) =>
        Array.from({ length: g.cantidad }, () => ({
          jugadorId: g.jugadorId, equipoId: g.equipoId, minuto: 0, partidoId: partido.id,
        }))
      ));
    }
    if (d.tarjetas.length) {
      await tx.insert(t.tarjetas).values(d.tarjetas.map((c) => ({ ...c, partidoId: partido.id })));
    }
    await tx.update(t.partidos).set({
      golesLocal,
      golesVisitante,
      penalesLocal: penales?.local ?? null,
      penalesVisitante: penales?.visitante ?? null,
      estado: "finalizado",
      fichaObservaciones: observaciones || null,
      fichaCompletada: true,
      fichaFechaCaptura: new Date(),
      updatedAt: new Date(),
    }).where(eq(t.partidos.id, partido.id));
    if (partido.ronda) await avanzarEliminatoria(tx, partido.id);
  });
  } catch (e) {
    if (e instanceof EliminatoriaError) return { error: e.message };
    throw e;
  }

  // Torneo con plantilla guardada: quien se capture se suma a ella
  await sumarAPlantilla(partido.torneoId, eventos);

  revalidatePath("/admin/ficha");
  revalidatePath("/admin/calendario");
  revalidatePath("/admin");
  return { ok: true };
}

/** Posición opcional: "" = sin especificar. */
const posicionOpcional = z.enum(["", ...POSICIONES], { message: "Posición inválida" }).default("");

const jugadorFichaSchema = z.object({
  partidoId: z.string().uuid(),
  equipoId: z.string().uuid(),
  nombre: z.string().trim().min(1, "Escribe el nombre del jugador").max(120),
  apellidoPaterno: z.string().trim().max(120).default(""),
  posicion: posicionOpcional,
  numero: z.preprocess(
    (v) => (v == null || (typeof v === "string" && v.trim() === "") ? null : v),
    z.coerce.number().int("Número inválido").min(0, "Número inválido").max(999, "Número inválido").nullable()
  ),
});

export type JugadorFichaResult = { error?: string; jugador?: { id: string; equipoId: string; nombre: string; torneoId: string } };

/**
 * Alta rápida de un jugador desde la ficha arbitral, para poder asignarle
 * goles o tarjetas sin salir de la captura. Queda aprobado (lo registra quien
 * dirige el partido); si lo da de alta un árbitro, se avisa a la liga.
 */
export async function crearJugadorDesdeFicha(input: unknown): Promise<JugadorFichaResult> {
  const { user, ligaId } = await requirePanelUser();
  if (user.rol === "admin_equipo") return { error: "Sin permiso para capturar fichas" };
  const parsed = jugadorFichaSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;

  const partido = await db.query.partidos.findFirst({
    where: (p, { eq }) => eq(p.id, d.partidoId),
    with: { torneo: { columns: { ligaId: true, estado: true } } },
  });
  if (!partido || partido.torneo.ligaId !== ligaId) return { error: "Partido no encontrado" };
  // Torneo terminado = historial: para corregir sus fichas, la liga primero lo reabre
  if (["finalizado", "cancelado"].includes(partido.torneo.estado) && user.rol !== "superadmin") {
    return { error: "El torneo ya terminó: sus fichas solo se pueden consultar. Para corregirlas, reabre el torneo desde Historial o Torneos" };
  }
  if (user.rol === "arbitro" && partido.arbitroId !== user.arbitroId) {
    return { error: "Solo puedes capturar tus partidos asignados" };
  }
  if (d.equipoId !== partido.equipoLocalId && d.equipoId !== partido.equipoVisitanteId) {
    return { error: "El equipo no juega este partido" };
  }

  const [nuevo] = await db.insert(t.jugadores).values({
    equipoId: d.equipoId,
    nombre: d.nombre,
    apellidoPaterno: d.apellidoPaterno,
    numero: d.numero,
    posicion: d.posicion,
    aprobado: true,
  }).returning({ id: t.jugadores.id });

  await sumarAPlantilla(partido.torneoId, [{ jugadorId: nuevo.id, equipoId: d.equipoId }]);

  if (user.rol === "arbitro") {
    const equipo = await db.query.equipos.findFirst({
      where: (e, { eq }) => eq(e.id, d.equipoId),
      columns: { nombre: true },
    });
    await emitirNotificacion({
      ligaId,
      tipo: "jugador_pendiente",
      titulo: `Jugador agregado en la ficha: ${d.nombre} ${d.apellidoPaterno}`.trim(),
      detalle: `El árbitro lo registró en el equipo ${equipo?.nombre ?? ""}; completa sus datos`.trim(),
      url: `/admin/jugadores?equipo=${d.equipoId}`,
    });
  }
  revalidatePath("/admin/jugadores");
  return {
    jugador: {
      id: nuevo.id,
      equipoId: d.equipoId,
      torneoId: partido.torneoId,
      nombre: `${d.numero != null ? `#${d.numero} ` : ""}${d.nombre} ${d.apellidoPaterno}`.trim(),
    },
  };
}
