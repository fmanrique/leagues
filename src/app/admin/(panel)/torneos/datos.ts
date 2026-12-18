import "server-only";
import { and, count, eq, sql } from "drizzle-orm";
import { db, tables as t } from "@/db";
import { fetchScheduleDesports } from "@/lib/desports";
import { slotsOcupados } from "@/lib/torneo-slots";
import type { TorneoRow } from "./TorneosClient";

/** Torneos de la liga (o uno solo) con sus conteos, para la lista y el formulario. */
export async function filasTorneos(ligaId: string, soloId?: string): Promise<TorneoRow[]> {
  const torneos = await db.query.torneos.findMany({
    where: (tr, { and, eq: eqOp }) => soloId ? and(eqOp(tr.ligaId, ligaId), eqOp(tr.id, soloId)) : eqOp(tr.ligaId, ligaId),
    orderBy: (tr, { desc }) => desc(tr.fechaInicio),
    with: { equipos: true, canchas: true, arbitros: true },
  });
  if (!torneos.length) return [];

  const conteos = await db.select({
    torneoId: t.partidos.torneoId,
    n: count(),
    // Mismo criterio que finalizarTorneo: sin ficha y no cancelado
    pendientes: sql<number>`(count(*) filter (where ${t.partidos.fichaCompletada} = false
      and ${t.partidos.estado} in ('programado', 'en_curso', 'suspendido', 'finalizado')))::int`,
    conResultados: sql<number>`(count(*) filter (where ${t.partidos.estado} in ('finalizado', 'en_curso')))::int`,
  })
    .from(t.partidos)
    .where(soloId ? eq(t.partidos.torneoId, soloId) : undefined)
    .groupBy(t.partidos.torneoId);
  const porTorneo = new Map(conteos.map((r) => [r.torneoId, r]));

  // Partidos programados cuyo grupo ya no coincide con el de sus equipos (se
  // cambiaron los grupos después de generar el calendario): hay que regenerar
  const desfasados = new Set((await db.execute<{ torneo_id: string }>(sql`
    select distinct p.torneo_id
    from ${t.partidos} p
    join ${t.torneos} tr on tr.id = p.torneo_id and tr.liga_id = ${ligaId}
    join ${t.torneoEquipos} l on l.torneo_id = p.torneo_id and l.equipo_id = p.equipo_local_id
    join ${t.torneoEquipos} v on v.torneo_id = p.torneo_id and v.equipo_id = p.equipo_visitante_id
    where p.estado = 'programado' and p.ronda is null and not l.retirado and not v.retirado
      and (p.grupo is distinct from l.grupo or l.grupo is distinct from v.grupo)
  `)).map((r) => r.torneo_id));

  const conLlaves = new Set((await db.selectDistinct({ id: t.eliminatoriaLlaves.torneoId }).from(t.eliminatoriaLlaves)
    .innerJoin(t.torneos, and(eq(t.torneos.id, t.eliminatoriaLlaves.torneoId), eq(t.torneos.ligaId, ligaId)))).map((r) => r.id));

  return torneos.map((tr) => ({
    id: tr.id,
    nombre: tr.nombre,
    rama: tr.rama,
    categoriaAnioMin: tr.categoriaAnioMin,
    categoriaAnioMax: tr.categoriaAnioMax,
    categoriaLibre: tr.categoriaLibre,
    tipoFutbol: tr.tipoFutbol,
    formato: tr.formato,
    partidosPorEquipo: tr.partidosPorEquipo,
    fechaInicio: tr.fechaInicio,
    diasJuego: tr.diasJuego,
    horarios: tr.horarios,
    horariosPorCancha: tr.horariosPorCancha,
    duracionPartido: tr.duracionPartido,
    descansoEntrePartidos: tr.descansoEntrePartidos,
    costoInscripcion: tr.costoInscripcion,
    costoArbitraje: tr.costoArbitraje,
    ocultarJornadasFuturas: tr.ocultarJornadasFuturas,
    estado: tr.estado,
    equipoIds: tr.equipos.map((e) => e.equipoId),
    canchaIds: tr.canchas.map((c) => c.canchaId),
    arbitroIds: tr.arbitros.map((a) => a.arbitroId),
    partidos: porTorneo.get(tr.id)?.n ?? 0,
    fichasPendientes: porTorneo.get(tr.id)?.pendientes ?? 0,
    grupos: Object.fromEntries(tr.equipos.filter((e) => e.grupo).map((e) => [e.equipoId, e.grupo!])),
    conResultados: porTorneo.get(tr.id)?.conResultados ?? 0,
    gruposDesfasados: desfasados.has(tr.id),
    conEliminatoria: conLlaves.has(tr.id),
  }));
}

/** Catálogos del formulario de torneo: equipos, canchas, árbitros, franjas DE-SPORTS y horarios ocupados. */
export async function opcionesFormTorneo(ligaId: string) {
  const [equipos, canchas, arbitros, liga, ocupados] = await Promise.all([
    db.query.equipos.findMany({
      where: (e, { and, eq: eqOp }) => and(eqOp(e.ligaId, ligaId), eqOp(e.activo, true)),
      orderBy: (e, { asc }) => asc(e.nombre),
      columns: { id: true, nombre: true, colorLocal: true, horarioFijo: true, horarioFijoMonto: true },
    }),
    db.query.canchas.findMany({
      where: (c, { and, eq: eqOp }) => and(eqOp(c.ligaId, ligaId), eqOp(c.activo, true)),
      orderBy: (c, { asc }) => asc(c.nombre),
      columns: { id: true, nombre: true },
    }),
    db.query.arbitros.findMany({
      where: (a, { and, eq: eqOp }) => and(eqOp(a.ligaId, ligaId), eqOp(a.activo, true)),
      orderBy: (a, { asc }) => asc(a.nombre),
      columns: { id: true, nombre: true, apellido: true },
    }),
    db.query.ligas.findFirst({ where: (l, { eq: eqOp }) => eqOp(l.id, ligaId), columns: { desportsLigaId: true } }),
    // Slots (día, cancha, hora) reservados por torneos vigentes: el form los
    // deshabilita para que dos torneos no compartan cancha y horario
    slotsOcupados(ligaId),
  ]);
  // Liga conectada a la plataforma de videos DE-SPORTS: los horarios del
  // torneo se eligen de las franjas de cámara en vez de captura libre
  const schedule = liga?.desportsLigaId ? await fetchScheduleDesports(liga.desportsLigaId) : null;
  return {
    equipos,
    canchas,
    arbitros: arbitros.map((a) => ({ id: a.id, nombre: `${a.nombre} ${a.apellido}`.trim() })),
    desports: schedule ? { dias: schedule.dias } : null,
    ocupados,
  };
}
