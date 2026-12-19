import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, count, eq, isNull, max, notInArray } from "drizzle-orm";
import { db, tables as t } from "@/db";
import { requireLigaAdmin } from "@/lib/authz";
import { PageHeader } from "@/components/admin/ui";
import { Icono } from "@/components/Icono";
import { computeStandings } from "@/lib/stats";
import { cargarLlaves } from "@/lib/eliminatoria-data";
import { barajar, clasificados, cruzarDirecta, esDirecta } from "@/lib/eliminatoria";
import { hoyMexico } from "@/lib/format";
import EliminatoriaClient from "./EliminatoriaClient";

export const metadata: Metadata = { title: "Eliminatoria" };

export default async function EliminatoriaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { ligaId } = await requireLigaAdmin();
  const torneo = await db.query.torneos.findFirst({
    where: (tr, { and: andOp, eq: eqOp }) => andOp(eqOp(tr.id, id), eqOp(tr.ligaId, ligaId)),
    columns: { id: true, nombre: true, estado: true, formato: true, fechaInicio: true },
    with: { equipos: { columns: { retirado: true }, with: { equipo: { columns: { id: true, nombre: true, colorLocal: true, logoUrl: true } } } } },
  });
  if (!torneo) notFound();

  const grupales = and(eq(t.partidos.torneoId, id), isNull(t.partidos.ronda));
  const [tabla, llaves, [{ pendientes }], [{ jugados, ultima }], canchas, arbitros] = await Promise.all([
    computeStandings(id), cargarLlaves(id),
    db.select({ pendientes: count() }).from(t.partidos).where(and(grupales, notInArray(t.partidos.estado, ["finalizado", "cancelado"]))),
    db.select({ jugados: count(), ultima: max(t.partidos.fecha) }).from(t.partidos).where(and(grupales, eq(t.partidos.estado, "finalizado"))),
    db.query.canchas.findMany({ where: (c, { eq: e }) => e(c.ligaId, ligaId), orderBy: (c, { asc }) => asc(c.nombre), columns: { id: true, nombre: true } }),
    db.query.arbitros.findMany({ where: (a, { and: an, eq: e }) => an(e(a.ligaId, ligaId), e(a.activo, true)), orderBy: (a, { asc }) => asc(a.nombre), columns: { id: true, nombre: true, apellido: true } }),
  ]);

  const directa = esDirecta(torneo);
  // Eliminación directa por armar: arranca con un sorteo, que la liga cambia o repite
  const equipos = torneo.equipos.filter((e) => !e.retirado)
    .map(({ equipo: e }) => ({ id: e.id, nombre: e.nombre, color: e.colorLocal, logoUrl: e.logoUrl, origen: null }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const sorteo = directa && !llaves.length ? cruzarDirecta(barajar(equipos.map((e) => e.id))) : [];

  // Fecha sugerida: el día siguiente al último partido de grupos (o hoy)
  const hoy = hoyMexico();
  const manana = ultima ? new Date(Date.parse(`${ultima}T12:00:00Z`) + 86400000).toISOString().slice(0, 10) : hoy;

  // Clasificados del cuadro que ya no coinciden con la tabla (se corrigió una ficha de grupos)
  const enCuadro = llaves.flatMap((l) => [l.local, l.visitante]).filter((e) => e?.origen);
  const numGrupos = new Set(tabla.map((r) => r.grupo)).size;
  const esperados = new Map(clasificados(tabla, Math.round(enCuadro.length / Math.max(1, numGrupos))).map((r) => [r.equipoId, `${r.posicion}${r.grupo}`]));
  const desfasada = enCuadro.length > 0 && enCuadro.some((e) => esperados.get(e!.id) !== e!.origen);

  return (
    <div>
      <Link href="/admin/torneos" className="text-sm font-semibold text-azul-600 hover:text-azul-800">
        <Icono nombre="flecha-izq" /> Torneos
      </Link>
      <PageHeader title={`${directa ? "Llave" : "Eliminatoria"} · ${torneo.nombre}`} subtitle="Partido único: quien gana avanza; los empates se definen en penales" />
      <EliminatoriaClient
        key={llaves.length ? "armada" : "por-armar"}
        torneoId={id}
        directa={directa ? { equipos, sorteo } : null}
        terminado={["finalizado", "cancelado"].includes(torneo.estado)}
        enCurso={torneo.estado === "en_curso"}
        conGrupos={tabla.length > 0 && tabla.every((r) => r.grupo) && numGrupos >= 2}
        tabla={tabla.map((r) => ({ equipoId: r.equipoId, nombre: r.nombre, grupo: r.grupo, posicion: r.posicion, retirado: r.retirado, pj: r.pj, pts: r.pts, dif: r.dif, gf: r.gf }))}
        pendientes={pendientes}
        jugados={jugados}
        fechaSugerida={directa ? torneo.fechaInicio : manana > hoy ? manana : hoy}
        llaves={llaves}
        desfasada={desfasada}
        canchas={canchas}
        arbitros={arbitros.map((a) => ({ id: a.id, nombre: `${a.nombre} ${a.apellido}`.trim() }))}
      />
    </div>
  );
}
