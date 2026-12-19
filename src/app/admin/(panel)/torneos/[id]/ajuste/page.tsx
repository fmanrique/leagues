import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { db, tables as t } from "@/db";
import { requireLigaAdmin } from "@/lib/authz";
import { esDirecta } from "@/lib/eliminatoria";
import AjusteClient from "./AjusteClient";

export const metadata: Metadata = { title: "Ajustes del torneo" };

export default async function AjustePage({ params }: { params: Promise<{ id: string }> }) {
  const { ligaId } = await requireLigaAdmin();
  const { id } = await params;

  const torneo = await db.query.torneos.findFirst({
    where: (tr, { and, eq }) => and(eq(tr.id, id), eq(tr.ligaId, ligaId)),
    with: {
      equipos: { with: { equipo: { columns: { id: true, nombre: true, colorLocal: true, logoUrl: true } } } },
    },
  });
  if (!torneo) notFound();
  // Sin jornadas que ajustar: los cruces se cambian en la llave
  if (esDirecta(torneo)) redirect(`/admin/torneos/${torneo.id}/eliminatoria`);

  const partidos = await db.query.partidos.findMany({
    // La eliminatoria no se ajusta aquí: sus cruces salen del cuadro
    where: (p, { and, eq, isNull }) => and(eq(p.torneoId, torneo.id), isNull(p.ronda)),
    orderBy: [asc(t.partidos.jornada), asc(t.partidos.fecha), asc(t.partidos.hora)],
    with: { cancha: { columns: { nombre: true } } },
    columns: {
      id: true, jornada: true, fecha: true, hora: true, estado: true,
      equipoLocalId: true, equipoVisitanteId: true, grupo: true, manual: true,
    },
  });

  // Fechas de cada equipo: con grupos sin fechas garantizadas, el todos
  // contra todos de SU grupo (los grupos pueden ser de distinto tamaño)
  const natural = (n: number) => (n >= 2 ? (torneo.formato === "ida_vuelta" ? 2 * (n - 1) : n - 1) : 0);
  const conGrupos = torneo.equipos.length > 0 && torneo.equipos.every((e) => e.grupo);
  const tamGrupo = new Map<string, number>();
  for (const e of torneo.equipos) if (e.grupo) tamGrupo.set(e.grupo, (tamGrupo.get(e.grupo) ?? 0) + 1);
  const objetivoDe = (grupo: string | null) => torneo.partidosPorEquipo
    ?? natural(conGrupos && grupo ? tamGrupo.get(grupo)! : torneo.equipos.length);
  const objetivos = torneo.equipos.map((e) => objetivoDe(e.grupo));
  const objetivo = objetivos.length ? Math.max(...objetivos) : 0;

  return (
    <AjusteClient
      torneo={{
        id: torneo.id,
        nombre: torneo.nombre,
        estado: torneo.estado,
        objetivo,
        objetivoVariable: new Set(objetivos).size > 1,
      }}
      equipos={torneo.equipos.map((te) => ({
        id: te.equipo.id,
        nombre: te.equipo.nombre,
        color: te.equipo.colorLocal,
        logoUrl: te.equipo.logoUrl,
        retirado: te.retirado,
        jornadaRetiro: te.jornadaRetiro,
        grupo: conGrupos ? te.grupo : null,
        objetivo: objetivoDe(te.grupo),
      })).sort((a, b) => (a.grupo ?? "").localeCompare(b.grupo ?? "") || a.nombre.localeCompare(b.nombre, "es"))}
      partidos={partidos.map((p) => ({
        id: p.id,
        jornada: p.jornada,
        fecha: p.fecha,
        hora: p.hora,
        estado: p.estado,
        canchaNombre: p.cancha?.nombre ?? "Por definir",
        localId: p.equipoLocalId,
        visitanteId: p.equipoVisitanteId,
        grupo: p.grupo,
        manual: p.manual,
      }))}
    />
  );
}
