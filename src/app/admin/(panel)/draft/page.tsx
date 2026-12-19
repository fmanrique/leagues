import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, tables as t } from "@/db";
import { requirePanelUser } from "@/lib/authz";
import { edad, hoyMexico, nombreCompleto } from "@/lib/format";
import DraftClient, { type TransferibleRow } from "./DraftClient";

export const metadata: Metadata = { title: "Draft de jugadores" };

/** Draft de transferibles: solo en el panel, para la liga y sus equipos. */
export default async function DraftPage() {
  const { user, ligaId } = await requirePanelUser();
  if (user.rol === "arbitro" || (user.rol === "admin_equipo" && !user.equipoId)) redirect("/admin");
  const miEquipo = user.rol === "admin_equipo" ? user.equipoId! : null;

  const destino = alias(t.equipos, "destino");
  const [liga, filas, candidatos, recibidos, busquedas, sugerencias] = await Promise.all([
    db.query.ligas.findFirst({ where: (l, { eq: eqOp }) => eqOp(l.id, ligaId), columns: { draftCierre: true } }),
    db.select({
      id: t.transferibles.id, estado: t.transferibles.estado, nota: t.transferibles.nota, busca: t.transferibles.posicion, golesRecibidos: t.transferibles.golesRecibidos,
      fichadoAt: t.transferibles.fichadoAt, equipoId: t.transferibles.equipoId,
      equipo: t.equipos.nombre, equipoColor: t.equipos.colorLocal, equipoLogoUrl: t.equipos.logoUrl,
      destinoId: destino.id, destino: destino.nombre, destinoColor: destino.colorLocal, destinoLogoUrl: destino.logoUrl,
      jugadorId: t.jugadores.id, equipoActual: t.jugadores.equipoId, activo: t.jugadores.activo,
      nombre: t.jugadores.nombre, apellidoPaterno: t.jugadores.apellidoPaterno, apellidoMaterno: t.jugadores.apellidoMaterno,
      fotoUrl: t.jugadores.fotoUrl, posicion: t.jugadores.posicion, fechaNacimiento: t.jugadores.fechaNacimiento,
      estatura: t.jugadores.estatura, peso: t.jugadores.peso,
    }).from(t.transferibles)
      .innerJoin(t.jugadores, eq(t.transferibles.jugadorId, t.jugadores.id))
      .innerJoin(t.equipos, eq(t.transferibles.equipoId, t.equipos.id))
      .leftJoin(destino, eq(t.transferibles.equipoDestinoId, destino.id))
      .where(eq(t.transferibles.ligaId, ligaId))
      .orderBy(desc(sql`coalesce(${t.transferibles.fichadoAt}, ${t.transferibles.createdAt})`)),
    // Jugadores que este usuario puede publicar
    db.select({
      id: t.jugadores.id, nombre: t.jugadores.nombre, apellidoPaterno: t.jugadores.apellidoPaterno,
      apellidoMaterno: t.jugadores.apellidoMaterno, equipo: t.equipos.nombre,
      equipoId: t.equipos.id, posicion: t.jugadores.posicion,
    }).from(t.jugadores).innerJoin(t.equipos, eq(t.jugadores.equipoId, t.equipos.id))
      .where(and(
        eq(t.equipos.ligaId, ligaId), eq(t.jugadores.activo, true), eq(t.jugadores.aprobado, true),
        miEquipo ? eq(t.equipos.id, miEquipo) : undefined,
      ))
      .orderBy(t.equipos.nombre, t.jugadores.nombre),
    // Goles que ha recibido cada equipo: referencia al publicar a un portero
    db.select({
      equipoId: t.equipos.id, partidos: sql<number>`count(*)::int`,
      goles: sql<number>`coalesce(sum(case when ${t.partidos.equipoLocalId} = ${t.equipos.id} then ${t.partidos.golesVisitante} else ${t.partidos.golesLocal} end), 0)::int`,
    }).from(t.equipos)
      .innerJoin(t.partidos, or(eq(t.partidos.equipoLocalId, t.equipos.id), eq(t.partidos.equipoVisitanteId, t.equipos.id)))
      .where(and(eq(t.equipos.ligaId, ligaId), eq(t.partidos.estado, "finalizado"), miEquipo ? eq(t.equipos.id, miEquipo) : undefined))
      .groupBy(t.equipos.id),
    // Solicitudes abiertas: qué posición busca cada equipo
    db.select({
      id: t.draftBusquedas.id, posicion: t.draftBusquedas.posicion, nota: t.draftBusquedas.nota,
      equipoId: t.equipos.id, equipo: t.equipos.nombre, color: t.equipos.colorLocal, logoUrl: t.equipos.logoUrl,
    }).from(t.draftBusquedas).innerJoin(t.equipos, eq(t.draftBusquedas.equipoId, t.equipos.id))
      .where(and(eq(t.draftBusquedas.ligaId, ligaId), eq(t.equipos.activo, true)))
      .orderBy(desc(t.draftBusquedas.createdAt)),
    // Jugadores sugeridos para esas solicitudes
    db.select({ id: t.draftSugerencias.id, busquedaId: t.draftSugerencias.busquedaId, transferibleId: t.draftSugerencias.transferibleId })
      .from(t.draftSugerencias).innerJoin(t.draftBusquedas, eq(t.draftSugerencias.busquedaId, t.draftBusquedas.id))
      .where(eq(t.draftBusquedas.ligaId, ligaId)).orderBy(t.draftSugerencias.createdAt),
  ]);

  // Disponible solo mientras siga activo y en el equipo que lo publicó
  const vigentes = filas.filter((f) => f.estado === "fichado" || (f.activo && f.equipoActual === f.equipoId));
  const jugadorIds = vigentes.map((f) => f.jugadorId);
  const [solicitudes, goles, tarjetas] = vigentes.length
    ? await Promise.all([
        db.select({
          id: t.transferibleSolicitudes.id, transferibleId: t.transferibleSolicitudes.transferibleId,
          equipoId: t.transferibleSolicitudes.equipoId, mensaje: t.transferibleSolicitudes.mensaje,
          estado: t.transferibleSolicitudes.estado, equipo: t.equipos.nombre, color: t.equipos.colorLocal, logoUrl: t.equipos.logoUrl,
        }).from(t.transferibleSolicitudes).innerJoin(t.equipos, eq(t.transferibleSolicitudes.equipoId, t.equipos.id))
          .where(inArray(t.transferibleSolicitudes.transferibleId, vigentes.map((f) => f.id)))
          .orderBy(t.transferibleSolicitudes.createdAt),
        db.select({ jugadorId: t.goles.jugadorId, torneoId: t.torneos.id, torneo: t.torneos.nombre, inicio: t.torneos.fechaInicio, n: sql<number>`count(*)::int` })
          .from(t.goles).innerJoin(t.partidos, eq(t.goles.partidoId, t.partidos.id)).innerJoin(t.torneos, eq(t.partidos.torneoId, t.torneos.id))
          .where(inArray(t.goles.jugadorId, jugadorIds)).groupBy(t.goles.jugadorId, t.torneos.id),
        db.select({
          jugadorId: t.tarjetas.jugadorId, torneoId: t.torneos.id, torneo: t.torneos.nombre, inicio: t.torneos.fechaInicio,
          amarillas: sql<number>`(count(*) filter (where ${t.tarjetas.tipo} = 'amarilla'))::int`,
          rojas: sql<number>`(count(*) filter (where ${t.tarjetas.tipo} = 'roja'))::int`,
        }).from(t.tarjetas).innerJoin(t.partidos, eq(t.tarjetas.partidoId, t.partidos.id)).innerJoin(t.torneos, eq(t.partidos.torneoId, t.torneos.id))
          .where(inArray(t.tarjetas.jugadorId, jugadorIds)).groupBy(t.tarjetas.jugadorId, t.torneos.id),
      ])
    : [[], [], []];

  const historialDe = (jugadorId: string) => {
    const m = new Map<string, { torneo: string; inicio: string; goles: number; amarillas: number; rojas: number }>();
    const de = (r: { torneoId: string; torneo: string; inicio: string }) => {
      let h = m.get(r.torneoId);
      if (!h) m.set(r.torneoId, (h = { torneo: r.torneo, inicio: r.inicio, goles: 0, amarillas: 0, rojas: 0 }));
      return h;
    };
    for (const g of goles) if (g.jugadorId === jugadorId) de(g).goles = g.n;
    for (const c of tarjetas) if (c.jugadorId === jugadorId) Object.assign(de(c), { amarillas: c.amarillas, rojas: c.rojas });
    return [...m.values()].sort((a, b) => b.inicio.localeCompare(a.inicio));
  };

  const transferibles: TransferibleRow[] = vigentes.map((f) => {
    const todas = solicitudes.filter((s) => s.transferibleId === f.id);
    const decide = miEquipo == null || f.equipoId === miEquipo;
    const mia = todas.find((s) => s.equipoId === miEquipo);
    return {
      id: f.id, estado: f.estado === "fichado" ? "fichado" : "disponible", nota: f.nota, golesRecibidos: f.golesRecibidos,
      nombre: nombreCompleto(f), fotoUrl: f.fotoUrl, posicion: f.posicion, busca: f.busca || f.posicion, buscaElegida: f.busca, edad: edad(f.fechaNacimiento),
      estatura: f.estatura, peso: f.peso,
      equipo: { id: f.equipoId, nombre: f.equipo, color: f.equipoColor, logoUrl: f.equipoLogoUrl },
      destino: f.destinoId ? { id: f.destinoId, nombre: f.destino!, color: f.destinoColor!, logoUrl: f.destinoLogoUrl } : null,
      historial: historialDe(f.jugadorId),
      decide,
      numSolicitudes: todas.filter((s) => s.estado === "pendiente").length,
      // Quién lo pidió solo lo ven la liga y el equipo del jugador
      solicitudes: decide ? todas.map((s) => ({ id: s.id, equipo: { id: s.equipoId, nombre: s.equipo, color: s.color, logoUrl: s.logoUrl }, mensaje: s.mensaje, estado: s.estado })) : [],
      miSolicitud: mia?.estado ?? null,
    };
  });

  // Quiénes están sugeridos solo lo ven la liga, quien busca y quien los sugirió
  const disponibles = new Map(vigentes.filter((f) => f.estado === "disponible").map((f) => [f.id, f.equipoId]));
  const sugeridosDe = (busquedaId: string) => sugerencias.filter((s) => s.busquedaId === busquedaId && disponibles.has(s.transferibleId));

  const publicados = new Set(vigentes.filter((f) => f.estado === "disponible").map((f) => f.jugadorId));
  return (
    <DraftClient
      cierre={liga?.draftCierre ?? null}
      abierto={liga?.draftCierre != null && liga.draftCierre >= hoyMexico()}
      hoy={hoyMexico()}
      miEquipo={miEquipo}
      transferibles={transferibles}
      candidatos={candidatos.filter((c) => !publicados.has(c.id)).map((c) => ({ id: c.id, nombre: nombreCompleto(c), equipo: c.equipo, equipoId: c.equipoId, posicion: c.posicion }))}
      recibidos={recibidos}
      busquedas={busquedas.map((b) => ({
        id: b.id, posicion: b.posicion, nota: b.nota, equipo: { id: b.equipoId, nombre: b.equipo, color: b.color, logoUrl: b.logoUrl },
        edita: miEquipo == null || b.equipoId === miEquipo,
        numSugeridos: sugeridosDe(b.id).length,
        sugeridos: sugeridosDe(b.id)
          .filter((s) => miEquipo == null || b.equipoId === miEquipo || disponibles.get(s.transferibleId) === miEquipo)
          .map((s) => ({ id: s.id, transferibleId: s.transferibleId })),
      }))}
    />
  );
}
