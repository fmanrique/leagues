import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, count, eq, inArray, max, ne } from "drizzle-orm";
import { db, tables as t } from "@/db";
import { requirePanelUser } from "@/lib/authz";
import { computeStandings, computeGoleadores } from "@/lib/stats";
import { PageHeader } from "@/components/admin/ui";
import HistorialClient, { type TorneoHistorico } from "./HistorialClient";
import { esDirecta } from "@/lib/eliminatoria";
import { campeonDe } from "@/lib/eliminatoria-data";

export const metadata: Metadata = { title: "Historial" };

export default async function HistorialPage() {
  const { user, ligaId } = await requirePanelUser();
  if (user.rol === "arbitro") redirect("/admin");
  const capitan = user.rol === "admin_equipo";
  if (capitan && !user.equipoId) redirect("/admin");

  // Torneos finalizados; el capitán solo ve en los que jugó su equipo
  let torneos = await db.query.torneos.findMany({
    where: (tr, { and, eq }) => and(eq(tr.ligaId, ligaId), eq(tr.estado, "finalizado")),
    orderBy: (tr, { desc }) => desc(tr.fechaInicio),
    columns: { id: true, nombre: true, formato: true, rama: true, fechaInicio: true, categoriaLibre: true, categoriaAnioMin: true, categoriaAnioMax: true },
  });
  if (capitan && torneos.length) {
    const mios = new Set((await db.select({ id: t.torneoEquipos.torneoId }).from(t.torneoEquipos)
      .where(and(eq(t.torneoEquipos.equipoId, user.equipoId!), inArray(t.torneoEquipos.torneoId, torneos.map((x) => x.id)))))
      .map((r) => r.id));
    torneos = torneos.filter((x) => mios.has(x.id));
  }

  const ids = torneos.map((x) => x.id);
  const [partidos, equipos] = ids.length
    ? await Promise.all([
        db.select({ id: t.partidos.torneoId, n: count(), fin: max(t.partidos.fecha) })
          .from(t.partidos)
          .where(and(inArray(t.partidos.torneoId, ids), ne(t.partidos.estado, "cancelado")))
          .groupBy(t.partidos.torneoId),
        db.select({ id: t.torneoEquipos.torneoId, n: count() })
          .from(t.torneoEquipos).where(inArray(t.torneoEquipos.torneoId, ids)).groupBy(t.torneoEquipos.torneoId),
      ])
    : [[], []];
  const resumen = await Promise.all(torneos.map(async (tr) => {
    const [tabla, goleo, porFinal] = await Promise.all([computeStandings(tr.id), computeGoleadores(tr.id, 1), campeonDe(tr.id)]);
    // Con grupos el campeón es quien ganó la final (sin eliminatoria no hay)
    const porTabla = esDirecta(tr) || tabla.some((r) => r.grupo) ? undefined : tabla.find((r) => !r.retirado);
    const campeon = porFinal ? { ...porFinal, pts: null } : porTabla ?? null;
    return { campeon, goleador: goleo[0] ?? null };
  }));

  const lista: TorneoHistorico[] = torneos.map((tr, i) => {
    const p = partidos.find((x) => x.id === tr.id);
    return {
      id: tr.id,
      nombre: tr.nombre,
      rama: tr.rama,
      categoria: tr.categoriaLibre ? "Libre"
        : tr.categoriaAnioMin && tr.categoriaAnioMax ? `${tr.categoriaAnioMin}–${tr.categoriaAnioMax}` : "",
      inicio: tr.fechaInicio,
      fin: p?.fin ?? null,
      partidos: p?.n ?? 0,
      equipos: equipos.find((x) => x.id === tr.id)?.n ?? 0,
      campeon: resumen[i].campeon
        ? { nombre: resumen[i].campeon!.nombre, color: resumen[i].campeon!.color, logoUrl: resumen[i].campeon!.logoUrl, pts: resumen[i].campeon!.pts }
        : null,
      goleador: resumen[i].goleador
        ? { nombre: resumen[i].goleador!.nombre, equipo: resumen[i].goleador!.equipo, goles: resumen[i].goleador!.goles }
        : null,
    };
  });

  return (
    <div>
      <PageHeader
        title="Historial"
        subtitle={capitan ? "Torneos terminados en los que jugó tu equipo" : "Torneos terminados: tabla final, goleo, resultados y fichas"}
      />
      <HistorialClient torneos={lista} />
    </div>
  );
}
