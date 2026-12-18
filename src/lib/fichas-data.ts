import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import { torneosConPlantilla } from "@/lib/plantilla-torneo";
import { db, tables as t } from "@/db";
import type { PartidoFicha, JugadorOpcion } from "@/app/admin/(panel)/ficha/FichaClient";

/**
 * Partidos (con goles y tarjetas) y nombres de jugadores para mostrar fichas
 * arbitrales de uno o varios torneos. Con arbitroId, solo sus partidos.
 */
export async function cargarFichas(torneoIds: string[], arbitroId?: string | null): Promise<{
  partidos: PartidoFicha[]; jugadores: JugadorOpcion[];
}> {
  if (!torneoIds.length) return { partidos: [], jugadores: [] };
  const partidos = await db.query.partidos.findMany({
    where: (p, { and, inArray, ne, eq }) =>
      arbitroId !== undefined
        ? and(inArray(p.torneoId, torneoIds), ne(p.estado, "cancelado"), eq(p.arbitroId, arbitroId ?? "00000000-0000-0000-0000-000000000000"))
        : and(inArray(p.torneoId, torneoIds), ne(p.estado, "cancelado")),
    orderBy: [asc(t.partidos.fecha), asc(t.partidos.hora)],
    with: {
      torneo: { columns: { nombre: true } },
      equipoLocal: { columns: { id: true, nombre: true, colorLocal: true } },
      equipoVisitante: { columns: { id: true, nombre: true, colorLocal: true } },
      goles: true,
      tarjetas: true,
    },
  });

  // Plantillas de todos los equipos que aparecen en los partidos listados
  const equipoIds = [...new Set(partidos.flatMap((p) => [p.equipoLocal.id, p.equipoVisitante.id]))];
  const jugadores = equipoIds.length
    ? await db.query.jugadores.findMany({
        where: (j, { and, inArray, eq }) => and(inArray(j.equipoId, equipoIds), eq(j.activo, true), eq(j.aprobado, true)),
        orderBy: (j, { asc: ascOp }) => ascOp(j.numero),
        columns: { id: true, equipoId: true, nombre: true, apellidoPaterno: true, numero: true },
      })
    : [];

  const etiqueta = (j: { nombre: string; apellidoPaterno: string; numero: number | null }, nota = "") =>
    `${j.numero != null ? `#${j.numero} ` : ""}${j.nombre} ${j.apellidoPaterno}${nota ? ` (${nota})` : ""}`.replace(/\s+/g, " ").trim();
  const opciones: JugadorOpcion[] = jugadores.map((j) => ({ id: j.id, equipoId: j.equipoId, nombre: etiqueta(j) }));

  // Torneos que se finalizaron alguna vez: sus fichas usan la plantilla guardada
  const conPlantilla = await torneosConPlantilla(torneoIds);
  const plantilla = conPlantilla.size
    ? await db.select({
        torneoId: t.torneoJugadores.torneoId, equipoId: t.torneoJugadores.equipoId, id: t.jugadores.id,
        nombre: t.jugadores.nombre, apellidoPaterno: t.jugadores.apellidoPaterno, numero: t.jugadores.numero,
        activo: t.jugadores.activo, equipoActual: t.jugadores.equipoId,
      }).from(t.torneoJugadores)
        .innerJoin(t.jugadores, eq(t.torneoJugadores.jugadorId, t.jugadores.id))
        .where(inArray(t.torneoJugadores.torneoId, [...conPlantilla]))
        .orderBy(asc(t.jugadores.numero))
    : [];
  const nota = (j: { activo: boolean; equipoActual: string }, equipoId: string) =>
    !j.activo ? "baja" : j.equipoActual !== equipoId ? "hoy en otro equipo" : "";
  for (const j of plantilla) {
    opciones.push({ id: j.id, equipoId: j.equipoId, torneoId: j.torneoId, nombre: etiqueta(j, nota(j, j.equipoId)) });
  }

  // Quien ya está en una ficha con un equipo y no aparece en sus opciones (se
  // dio de baja o cambió de equipo): se agrega solo para ese torneo, para que
  // al editar la ficha no salga vacío ni con otro nombre
  const cubierto = new Set([
    ...jugadores.map((j) => `*|${j.equipoId}|${j.id}`),
    ...plantilla.map((j) => `${j.torneoId}|${j.equipoId}|${j.id}`),
  ]);
  const faltan = new Map<string, { torneoId: string; equipoId: string; jugadorId: string }>();
  for (const p of partidos) {
    for (const e of [...p.goles, ...p.tarjetas]) {
      const k = `${p.torneoId}|${e.equipoId}|${e.jugadorId}`;
      const enActual = !conPlantilla.has(p.torneoId) && cubierto.has(`*|${e.equipoId}|${e.jugadorId}`);
      if (!enActual && !cubierto.has(k)) faltan.set(k, { torneoId: p.torneoId, equipoId: e.equipoId, jugadorId: e.jugadorId });
    }
  }
  if (faltan.size) {
    const info = new Map((await db.query.jugadores.findMany({
      where: (j, { inArray: inArr }) => inArr(j.id, [...new Set([...faltan.values()].map((f) => f.jugadorId))]),
      columns: { id: true, equipoId: true, nombre: true, apellidoPaterno: true, numero: true, activo: true },
    })).map((j) => [j.id, j]));
    for (const f of faltan.values()) {
      const j = info.get(f.jugadorId);
      if (!j) continue;
      opciones.push({
        id: j.id, equipoId: f.equipoId, torneoId: f.torneoId,
        nombre: etiqueta(j, nota({ activo: j.activo, equipoActual: j.equipoId }, f.equipoId)),
      });
    }
  }

  return {
    partidos: partidos.map((p) => ({
      id: p.id,
      torneo: p.torneo.nombre,
      torneoId: p.torneoId,
      plantilla: conPlantilla.has(p.torneoId),
      jornada: p.jornada,
      grupo: p.grupo,
      ronda: p.ronda,
      penalesLocal: p.penalesLocal,
      penalesVisitante: p.penalesVisitante,
      fecha: p.fecha,
      hora: p.hora,
      estado: p.estado,
      golesLocal: p.golesLocal,
      golesVisitante: p.golesVisitante,
      fichaCompletada: p.fichaCompletada,
      fichaFechaCaptura: p.fichaFechaCaptura?.toISOString() ?? null,
      observaciones: p.fichaObservaciones ?? "",
      local: p.equipoLocal,
      visitante: p.equipoVisitante,
      goles: p.goles.map((g) => ({ jugadorId: g.jugadorId, equipoId: g.equipoId, minuto: g.minuto })),
      tarjetas: p.tarjetas.map((c) => ({ jugadorId: c.jugadorId, equipoId: c.equipoId, tipo: c.tipo, minuto: c.minuto })),
    })),
    jugadores: opciones,
  };
}
