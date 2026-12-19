import type { Metadata } from "next";
import { asc, sql } from "drizzle-orm";
import { db, tables as t } from "@/db";
import { requirePanelUser } from "@/lib/authz";
import { esDirecta } from "@/lib/eliminatoria";
import { hoyMexico } from "@/lib/format";
import CalendarioClient from "./CalendarioClient";

export const metadata: Metadata = { title: "Calendario" };

export default async function CalendarioPage({ searchParams }: {
  searchParams: Promise<{ torneo?: string }>;
}) {
  const { user, ligaId } = await requirePanelUser();
  const { torneo: torneoParam } = await searchParams;

  const torneos = await db.query.torneos.findMany({
    where: (tr, { eq }) => eq(tr.ligaId, ligaId),
    orderBy: (tr, { desc }) => desc(tr.fechaInicio),
    columns: { id: true, nombre: true, estado: true, formato: true },
  });

  // Capitán y árbitro: se abre en el torneo de su siguiente partido (o del último)
  const equipoUsuario = user.rol === "admin_equipo" ? user.equipoId : null;
  const arbitroUsuario = user.rol === "arbitro" ? user.arbitroId : null;
  const enCurso = torneos.filter((tr) => tr.estado === "en_curso").map((tr) => tr.id);
  const propio = (equipoUsuario || arbitroUsuario) && enCurso.length
    ? await db.query.partidos.findFirst({
        where: (p, { and, or, eq, ne, inArray }) => and(
          inArray(p.torneoId, enCurso), ne(p.estado, "cancelado"),
          equipoUsuario
            ? or(eq(p.equipoLocalId, equipoUsuario), eq(p.equipoVisitanteId, equipoUsuario))
            : eq(p.arbitroId, arbitroUsuario!),
        ),
        // Primero lo que viene (el más próximo); si no hay, lo más reciente
        orderBy: [
          sql`(${t.partidos.estado} = 'programado' and ${t.partidos.fecha} >= ${hoyMexico()}) desc`,
          sql`abs(${t.partidos.fecha}::date - ${hoyMexico()}::date)`,
          asc(t.partidos.hora),
        ],
        columns: { torneoId: true },
      })
    : undefined;

  const torneoId = torneos.find((tr) => tr.id === torneoParam)?.id
    ?? propio?.torneoId
    ?? torneos.find((tr) => tr.estado === "en_curso")?.id
    ?? torneos[0]?.id
    ?? null;

  const partidos = torneoId
    ? await db.query.partidos.findMany({
        where: (p, { eq }) => eq(p.torneoId, torneoId),
        orderBy: [asc(t.partidos.jornada), asc(t.partidos.fecha), asc(t.partidos.hora)],
        with: {
          equipoLocal: { columns: { id: true, nombre: true, colorLocal: true } },
          equipoVisitante: { columns: { id: true, nombre: true, colorLocal: true } },
          cancha: { columns: { id: true, nombre: true } },
          arbitro: { columns: { id: true, nombre: true, apellido: true } },
        },
      })
    : [];

  const equiposTorneo = torneoId
    ? await db.query.torneoEquipos.findMany({
        where: (te, { eq }) => eq(te.torneoId, torneoId),
        with: { equipo: { columns: { id: true, nombre: true, horarioFijo: true } } },
        columns: { grupo: true, retirado: true },
      })
    : [];

  const torneoSel = torneos.find((tr) => tr.id === torneoId);
  const enEliminatoria = torneoId
    ? await db.query.eliminatoriaLlaves.findFirst({
        where: (l, { eq }) => eq(l.torneoId, torneoId), columns: { id: true },
      })
    : undefined;
  const canEdit = user.rol === "superadmin" || user.rol === "admin_liga";

  const [canchas, arbitros] = await Promise.all([
    db.query.canchas.findMany({
      where: (c, { and, eq }) => and(eq(c.ligaId, ligaId), eq(c.activo, true)),
      orderBy: (c, { asc }) => asc(c.nombre),
      columns: { id: true, nombre: true },
    }),
    db.query.arbitros.findMany({
      where: (a, { and, eq }) => and(eq(a.ligaId, ligaId), eq(a.activo, true)),
      orderBy: (a, { asc }) => asc(a.nombre),
      columns: { id: true, nombre: true, apellido: true },
    }),
  ]);

  return (
    <CalendarioClient
      key={torneoId ?? "sin-torneo"}
      torneos={torneos}
      torneoActivo={torneoId}
      partidos={partidos.map((p) => ({
        id: p.id,
        jornada: p.jornada,
        fecha: p.fecha,
        hora: p.hora,
        estado: p.estado,
        fichaCompletada: p.fichaCompletada,
        golesLocal: p.golesLocal,
        golesVisitante: p.golesVisitante,
        canchaId: p.cancha?.id ?? "",
        canchaNombre: p.cancha?.nombre ?? "Por definir",
        arbitroId: p.arbitro?.id ?? "",
        arbitroNombre: p.arbitro ? `${p.arbitro.nombre} ${p.arbitro.apellido}`.trim() : "Por definir",
        videoUrl: p.videoUrl,
        grupo: p.grupo,
        ronda: p.ronda,
        manual: p.manual,
        penalesLocal: p.penalesLocal,
        penalesVisitante: p.penalesVisitante,
        local: p.equipoLocal,
        visitante: p.equipoVisitante,
      }))}
      equiposTorneo={equiposTorneo
        .map((te) => ({ ...te.equipo, grupo: te.grupo, retirado: te.retirado }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre))}
      canchas={canchas}
      arbitros={arbitros.map((a) => ({ id: a.id, nombre: `${a.nombre} ${a.apellido}`.trim() }))}
      canEdit={canEdit}
      puedeAgregar={canEdit && torneoSel != null && !enEliminatoria && !esDirecta(torneoSel) &&
        !["finalizado", "cancelado"].includes(torneoSel.estado)}
      sinIniciar={torneoSel != null && ["configuracion", "inscripciones"].includes(torneoSel.estado)}
      equipoUsuario={equipoUsuario}
      arbitroUsuario={arbitroUsuario}
    />
  );
}
