import "server-only";
import { cache } from "react";
import { and, asc, count, eq, inArray } from "drizzle-orm";
import { db, tables as t } from "@/db";
import { hoyMexico } from "@/lib/format";
import { partidosVisibles } from "@/lib/jornadas-visibles";

/** Liga pública por slug (solo activas), cacheada por request. */
export const getLigaPublica = cache(async (slug: string) => {
  return db.query.ligas.findFirst({
    where: (l, { and, eq: eqOp }) => and(eqOp(l.slug, slug), eqOp(l.activo, true)),
    columns: {
      id: true, slug: true, nombre: true, logoUrl: true,
      colorPrimario: true, colorSecundario: true, colorAcento: true,
      fondoRolUrl: true, fondoOgUrl: true, direccion: true, email: true, telefono: true,
      desportsLigaId: true,
    },
  });
});

/** Mapa nombre de cancha → nombre en DE-SPORTS (para enlazar videos). */
export const getCanchasDesports = cache(async (ligaId: string) => {
  const canchas = await db.query.canchas.findMany({
    where: (c, { eq: eqOp }) => eqOp(c.ligaId, ligaId),
    columns: { nombre: true, desportsCourt: true },
  });
  return new Map(canchas.filter((c) => c.desportsCourt).map((c) => [c.nombre, c.desportsCourt!]));
});

/** Torneos visibles públicamente (en curso o finalizados). */
export const getTorneosPublicos = cache(async (ligaId: string) => {
  return db.query.torneos.findMany({
    where: (tr, { and, eq: eqOp, inArray }) =>
      and(eqOp(tr.ligaId, ligaId), inArray(tr.estado, ["en_curso", "finalizado"])),
    orderBy: (tr, { desc }) => desc(tr.fechaInicio),
    columns: {
      id: true, nombre: true, rama: true, tipoFutbol: true, formato: true,
      fechaInicio: true, estado: true, categoriaLibre: true,
      categoriaAnioMin: true, categoriaAnioMax: true, ocultarJornadasFuturas: true,
    },
  });
});

/** Torneo activo por defecto (en curso, o el más reciente). */
export async function getTorneoDefault(ligaId: string, torneoId?: string) {
  const torneos = await getTorneosPublicos(ligaId);
  return torneos.find((tr) => tr.id === torneoId)
    ?? torneos.find((tr) => tr.estado === "en_curso")
    ?? torneos[0]
    ?? null;
}

/**
 * Partidos de un torneo con datos públicos, ordenados por jornada/fecha. Si el
 * torneo oculta las jornadas futuras, aquí mismo se quitan: páginas, imágenes y
 * API salen de esta lista.
 */
export const getPartidosPublicos = cache(async (torneoId: string) => {
  const torneo = await db.query.torneos.findFirst({
    where: (tr, { eq: eqOp }) => eqOp(tr.id, torneoId),
    columns: { ocultarJornadasFuturas: true, estado: true },
  });
  const todos = await db.query.partidos.findMany({
    where: (p, { eq: eqOp }) => eqOp(p.torneoId, torneoId),
    orderBy: [asc(t.partidos.jornada), asc(t.partidos.fecha), asc(t.partidos.hora)],
    with: {
      equipoLocal: { columns: { id: true, nombre: true, colorLocal: true, logoUrl: true } },
      equipoVisitante: { columns: { id: true, nombre: true, colorLocal: true, logoUrl: true } },
      cancha: { columns: { nombre: true, direccion: true } },
      arbitro: { columns: { nombre: true, apellido: true } },
    },
  });
  const partidos = torneo?.ocultarJornadasFuturas && torneo.estado === "en_curso"
    ? partidosVisibles(todos, hoyMexico())
    : todos;
  return partidos.map((p) => ({
    id: p.id,
    jornada: p.jornada,
    ronda: p.ronda,
    grupo: p.grupo,
    fecha: p.fecha,
    hora: p.hora,
    estado: p.estado,
    videoUrl: p.videoUrl,
    golesLocal: p.golesLocal,
    golesVisitante: p.golesVisitante,
    penalesLocal: p.penalesLocal,
    penalesVisitante: p.penalesVisitante,
    cancha: p.cancha?.nombre ?? null,
    arbitro: p.arbitro ? `${p.arbitro.nombre} ${p.arbitro.apellido}`.trim() : null,
    local: p.equipoLocal,
    visitante: p.equipoVisitante,
  }));
});

/** Equipos de una liga con conteo de jugadores (datos públicos). */
export const getEquiposPublicos = cache(async (ligaId: string) => {
  const equipos = await db.query.equipos.findMany({
    where: (e, { and, eq: eqOp }) => and(eqOp(e.ligaId, ligaId), eqOp(e.activo, true)),
    orderBy: (e, { asc: ascOp }) => ascOp(e.nombre),
    columns: { id: true, nombre: true, logoUrl: true, colorLocal: true, colorVisitante: true, rama: true },
  });
  return equipos;
});

/** Plantilla pública de un equipo (sin datos personales sensibles). */
export const getPlantillaPublica = cache(async (equipoId: string) => {
  return db.query.jugadores.findMany({
    where: (j, { and, eq: eqOp }) => and(eqOp(j.equipoId, equipoId), eqOp(j.activo, true), eqOp(j.aprobado, true)),
    orderBy: (j, { asc: ascOp }) => ascOp(j.numero),
    columns: { id: true, nombre: true, apellidoPaterno: true, numero: true, posicion: true, fotoUrl: true },
  });
});

/**
 * Goles y tarjetas de cada jugador de un equipo en un torneo (para la
 * plantilla pública). Solo cuenta lo que el jugador hizo con ESTE equipo.
 */
export const getStatsJugadoresEquipo = cache(async (torneoId: string, equipoId: string) => {
  const [goles, tarjetas] = await Promise.all([
    db.select({ jugadorId: t.goles.jugadorId, n: count() })
      .from(t.goles)
      .innerJoin(t.partidos, eq(t.goles.partidoId, t.partidos.id))
      .where(and(eq(t.partidos.torneoId, torneoId), eq(t.goles.equipoId, equipoId)))
      .groupBy(t.goles.jugadorId),
    db.select({ jugadorId: t.tarjetas.jugadorId, tipo: t.tarjetas.tipo, n: count() })
      .from(t.tarjetas)
      .innerJoin(t.partidos, eq(t.tarjetas.partidoId, t.partidos.id))
      .where(and(eq(t.partidos.torneoId, torneoId), eq(t.tarjetas.equipoId, equipoId)))
      .groupBy(t.tarjetas.jugadorId, t.tarjetas.tipo),
  ]);
  const stats = new Map<string, { goles: number; amarillas: number; rojas: number }>();
  const de = (id: string) => {
    let s = stats.get(id);
    if (!s) stats.set(id, (s = { goles: 0, amarillas: 0, rojas: 0 }));
    return s;
  };
  for (const g of goles) de(g.jugadorId).goles = g.n;
  for (const c of tarjetas) de(c.jugadorId)[c.tipo === "roja" ? "rojas" : "amarillas"] = c.n;
  return { stats, golesConJugador: goles.reduce((acc, g) => acc + g.n, 0) };
});

/**
 * Goleadores y tarjetas de cada partido (para mostrarlos bajo cada equipo en
 * las tarjetas de partido). Nombre corto: nombre + apellido paterno.
 */
export async function getEventosPartidos(partidoIds: string[]) {
  // Todos los pedidos llevan entrada, aunque no tengan goles ni tarjetas
  // (un default sin goleadores igual muestra "×N por default")
  const eventos = new Map<string, EventosPartido>(partidoIds.map((id) => [id, { goles: [], tarjetas: [] }]));
  if (!partidoIds.length) return eventos;
  const [goles, tarjetas] = await Promise.all([
    db.select({ partidoId: t.goles.partidoId, equipoId: t.goles.equipoId, jugadorId: t.goles.jugadorId,
      nombre: t.jugadores.nombre, apellido: t.jugadores.apellidoPaterno, n: count() })
      .from(t.goles).innerJoin(t.jugadores, eq(t.goles.jugadorId, t.jugadores.id))
      .where(inArray(t.goles.partidoId, partidoIds))
      .groupBy(t.goles.partidoId, t.goles.equipoId, t.goles.jugadorId, t.jugadores.nombre, t.jugadores.apellidoPaterno),
    db.select({ partidoId: t.tarjetas.partidoId, equipoId: t.tarjetas.equipoId, tipo: t.tarjetas.tipo,
      nombre: t.jugadores.nombre, apellido: t.jugadores.apellidoPaterno })
      .from(t.tarjetas).innerJoin(t.jugadores, eq(t.tarjetas.jugadorId, t.jugadores.id))
      .where(inArray(t.tarjetas.partidoId, partidoIds))
      .orderBy(asc(t.tarjetas.minuto)),
  ]);
  const de = (id: string) => {
    let e = eventos.get(id);
    if (!e) eventos.set(id, (e = { goles: [], tarjetas: [] }));
    return e;
  };
  const nombre = (x: { nombre: string; apellido: string }) => `${x.nombre} ${x.apellido}`.replace(/\s+/g, " ").trim();
  for (const g of goles) de(g.partidoId).goles.push({ equipoId: g.equipoId, nombre: nombre(g), n: g.n });
  for (const c of tarjetas) de(c.partidoId).tarjetas.push({ equipoId: c.equipoId, nombre: nombre(c), tipo: c.tipo });
  for (const e of eventos.values()) e.goles.sort((a, b) => b.n - a.n || a.nombre.localeCompare(b.nombre, "es"));
  return eventos;
}
export interface EventosPartido {
  goles: { equipoId: string; nombre: string; n: number }[];
  tarjetas: { equipoId: string; nombre: string; tipo: "amarilla" | "roja" }[];
}

/** Banners del carrusel de la liga, en su orden. */
export const getBannersLiga = cache(async (ligaId: string) => {
  return db.select({ id: t.ligaBanners.id, imagenUrl: t.ligaBanners.imagenUrl, enlace: t.ligaBanners.enlace })
    .from(t.ligaBanners)
    .where(eq(t.ligaBanners.ligaId, ligaId))
    .orderBy(asc(t.ligaBanners.orden), asc(t.ligaBanners.createdAt));
});

/** Jugadores de la liga para el buscador público, con sus goles en torneos públicos. */
export const getJugadoresPublicos = cache(async (ligaId: string) => {
  const torneos = (await getTorneosPublicos(ligaId)).map((tr) => tr.id);
  const [filas, goles] = await Promise.all([
    db.select({
      id: t.jugadores.id, nombre: t.jugadores.nombre, apellido: t.jugadores.apellidoPaterno,
      numero: t.jugadores.numero, posicion: t.jugadores.posicion, fotoUrl: t.jugadores.fotoUrl,
      equipoId: t.equipos.id, equipo: t.equipos.nombre, equipoColor: t.equipos.colorLocal,
    })
      .from(t.jugadores).innerJoin(t.equipos, eq(t.jugadores.equipoId, t.equipos.id))
      .where(and(eq(t.equipos.ligaId, ligaId), eq(t.equipos.activo, true), eq(t.jugadores.activo, true), eq(t.jugadores.aprobado, true)))
      .orderBy(asc(t.jugadores.nombre), asc(t.jugadores.apellidoPaterno)),
    torneos.length
      ? db.select({ jugadorId: t.goles.jugadorId, n: count() })
          .from(t.goles).innerJoin(t.partidos, eq(t.goles.partidoId, t.partidos.id))
          .where(inArray(t.partidos.torneoId, torneos))
          .groupBy(t.goles.jugadorId)
      : Promise.resolve([]),
  ]);
  const de = new Map(goles.map((g) => [g.jugadorId, g.n]));
  return filas.map(({ apellido, ...j }) => ({ ...j, nombre: `${j.nombre} ${apellido}`.trim(), goles: de.get(j.id) ?? 0 }));
});

/**
 * Siguiente partido de un equipo en los torneos en curso (para la ficha del
 * jugador). Sale de los partidos públicos: respeta lo que la liga oculta.
 */
export async function getProximoPartidoEquipo(ligaId: string, equipoId: string, hoy: string) {
  const torneos = (await getTorneosPublicos(ligaId)).filter((tr) => tr.estado === "en_curso");
  const listas = await Promise.all(torneos.map(async (tr) =>
    (await getPartidosPublicos(tr.id))
      .filter((p) => p.estado === "programado" && p.fecha >= hoy && (p.local.id === equipoId || p.visitante.id === equipoId))
      .map((p) => ({ ...p, torneoId: tr.id, torneo: tr.nombre }))
  ));
  return listas.flat().sort((a, b) => `${a.fecha} ${a.hora}`.localeCompare(`${b.fecha} ${b.hora}`))[0] ?? null;
}

/**
 * Ficha pública de un jugador: datos básicos (sin datos personales sensibles)
 * y sus goles y tarjetas por torneo público de la liga. Solo jugadores
 * activos y aprobados.
 */
export const getJugadorPublico = cache(async (ligaId: string, jugadorId: string) => {
  const [fila] = await db
    .select({
      id: t.jugadores.id, nombre: t.jugadores.nombre, apellidoPaterno: t.jugadores.apellidoPaterno,
      apellidoMaterno: t.jugadores.apellidoMaterno, numero: t.jugadores.numero, posicion: t.jugadores.posicion,
      fotoUrl: t.jugadores.fotoUrl,
      equipoId: t.equipos.id, equipoNombre: t.equipos.nombre, equipoLogoUrl: t.equipos.logoUrl,
      equipoColor: t.equipos.colorLocal,
    })
    .from(t.jugadores)
    .innerJoin(t.equipos, eq(t.jugadores.equipoId, t.equipos.id))
    .where(and(eq(t.jugadores.id, jugadorId), eq(t.equipos.ligaId, ligaId),
      eq(t.jugadores.activo, true), eq(t.jugadores.aprobado, true)));
  if (!fila) return null;

  const torneos = await getTorneosPublicos(ligaId);
  const ids = torneos.map((tr) => tr.id);
  const porTorneo = new Map(torneos.map((tr) => [tr.id, {
    torneoId: tr.id, torneo: tr.nombre, estado: tr.estado, goles: 0, amarillas: 0, rojas: 0,
  }]));
  if (ids.length) {
    const [goles, tarjetas] = await Promise.all([
      db.select({ torneoId: t.partidos.torneoId, n: count() })
        .from(t.goles).innerJoin(t.partidos, eq(t.goles.partidoId, t.partidos.id))
        .where(and(eq(t.goles.jugadorId, jugadorId), inArray(t.partidos.torneoId, ids)))
        .groupBy(t.partidos.torneoId),
      db.select({ torneoId: t.partidos.torneoId, tipo: t.tarjetas.tipo, n: count() })
        .from(t.tarjetas).innerJoin(t.partidos, eq(t.tarjetas.partidoId, t.partidos.id))
        .where(and(eq(t.tarjetas.jugadorId, jugadorId), inArray(t.partidos.torneoId, ids)))
        .groupBy(t.partidos.torneoId, t.tarjetas.tipo),
    ]);
    for (const g of goles) porTorneo.get(g.torneoId)!.goles = g.n;
    for (const c of tarjetas) porTorneo.get(c.torneoId)![c.tipo === "roja" ? "rojas" : "amarillas"] = c.n;
  }
  const historial = [...porTorneo.values()].filter((h) => h.goles || h.amarillas || h.rojas);
  return { ...fila, historial };
});
