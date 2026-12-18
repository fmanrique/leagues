import "server-only";
import { cache } from "react";
import { and, eq, inArray } from "drizzle-orm";
import { db, tables as t } from "@/db";
import { ladoGanador, nombreRonda, podio, siguienteLlave, type EquipoLlave, type Llave, type Ronda } from "@/lib/eliminatoria";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** El cambio dejaría el cuadro inconsistente; el mensaje es para el usuario. */
export class EliminatoriaError extends Error {}

const mini = (e: { id: string; nombre: string; colorLocal: string; logoUrl: string | null } | null, origen: string | null): EquipoLlave | null =>
  e ? { id: e.id, nombre: e.nombre, color: e.colorLocal, logoUrl: e.logoUrl, origen } : null;

/** Cuadro completo de un torneo (vacío si no tiene eliminatoria). */
export const cargarLlaves = cache(async (torneoId: string): Promise<Llave[]> => {
  const cols = { columns: { id: true, nombre: true, colorLocal: true, logoUrl: true } } as const;
  const filas = await db.query.eliminatoriaLlaves.findMany({
    where: (l, { eq: eqOp }) => eqOp(l.torneoId, torneoId),
    orderBy: (l, { asc }) => asc(l.orden),
    with: {
      equipoLocal: cols, equipoVisitante: cols, cancha: { columns: { nombre: true } },
      partido: { with: { cancha: { columns: { nombre: true } } } },
    },
  });
  return filas.map((l) => {
    const p = l.partido;
    const jugado = p?.estado === "finalizado" ? p : null;
    return {
      id: l.id, ronda: l.ronda as Ronda, orden: l.orden, partidoId: p?.id ?? null,
      local: mini(l.equipoLocal, l.origenLocal), visitante: mini(l.equipoVisitante, l.origenVisitante),
      fecha: p?.fecha ?? l.fecha, hora: p?.hora ?? l.hora,
      cancha: (p ? p.cancha : l.cancha)?.nombre ?? null,
      canchaId: p ? p.canchaId : l.canchaId, arbitroId: p ? p.arbitroId : l.arbitroId,
      estado: p?.estado ?? null,
      golesLocal: jugado?.golesLocal ?? null, golesVisitante: jugado?.golesVisitante ?? null,
      penalesLocal: jugado?.penalesLocal ?? null, penalesVisitante: jugado?.penalesVisitante ?? null,
      ganador: jugado ? ladoGanador(jugado) : null,
    };
  });
});

/** De estos torneos, los que ya tienen su cuadro. */
export async function torneosConLlaves(torneoIds: string[]): Promise<string[]> {
  if (!torneoIds.length) return [];
  return (await db.selectDistinct({ id: t.eliminatoriaLlaves.torneoId }).from(t.eliminatoriaLlaves)
    .where(inArray(t.eliminatoriaLlaves.torneoId, torneoIds))).map((r) => r.id);
}

export const campeonDe = async (torneoId: string) => podio(await cargarLlaves(torneoId)).campeon;

/** Crea el partido de una llave si ya tiene sus dos equipos. */
export async function crearPartidoDeLlave(tx: Tx, llaveId: string): Promise<void> {
  const [l] = await tx.select().from(t.eliminatoriaLlaves).where(eq(t.eliminatoriaLlaves.id, llaveId));
  if (!l || l.partidoId || !l.equipoLocalId || !l.equipoVisitanteId) return;
  const [p] = await tx.insert(t.partidos).values({
    torneoId: l.torneoId, jornada: l.jornada, ronda: l.ronda, fecha: l.fecha, hora: l.hora,
    canchaId: l.canchaId, arbitroId: l.arbitroId, equipoLocalId: l.equipoLocalId, equipoVisitanteId: l.equipoVisitanteId,
  }).returning({ id: t.partidos.id });
  await tx.update(t.eliminatoriaLlaves).set({ partidoId: p.id }).where(eq(t.eliminatoriaLlaves.id, l.id));
}

/**
 * Pasa al ganador de un partido (y al perdedor de semifinal, al tercer lugar)
 * a su siguiente llave. Al corregir una ficha reemplaza al que había pasado,
 * salvo que esa siguiente llave ya se haya jugado.
 */
export async function avanzarEliminatoria(tx: Tx, partidoId: string): Promise<void> {
  const [llave] = await tx.select().from(t.eliminatoriaLlaves).where(eq(t.eliminatoriaLlaves.partidoId, partidoId));
  if (!llave) return;
  const [p] = await tx.select().from(t.partidos).where(eq(t.partidos.id, partidoId));
  const gana = ladoGanador(p);
  if (!gana) throw new EliminatoriaError("Partido de eliminatoria empatado: captura los penales");
  const ganador = gana === "local" ? p.equipoLocalId : p.equipoVisitanteId;
  const perdedor = gana === "local" ? p.equipoVisitanteId : p.equipoLocalId;

  const destinos: { ronda: Ronda; orden: number; lado: "local" | "visitante"; equipoId: string }[] = [];
  const sig = siguienteLlave(llave.ronda, llave.orden);
  if (sig) destinos.push({ ...sig, equipoId: ganador });
  if (llave.ronda === "semifinal") {
    destinos.push({ ronda: "tercer_lugar", orden: 0, lado: llave.orden === 0 ? "local" : "visitante", equipoId: perdedor });
  }

  for (const d of destinos) {
    // Bloqueo: dos semifinales capturadas a la vez no deben pisarse
    const [destino] = await tx.select().from(t.eliminatoriaLlaves).where(and(
      eq(t.eliminatoriaLlaves.torneoId, llave.torneoId), eq(t.eliminatoriaLlaves.ronda, d.ronda), eq(t.eliminatoriaLlaves.orden, d.orden),
    )).for("update");
    if (!destino) continue; // sin partido por el tercer lugar
    const columna = d.lado === "local" ? "equipoLocalId" as const : "equipoVisitanteId" as const;
    if (destino[columna] === d.equipoId) continue;
    if (destino.partidoId) {
      const [sigP] = await tx.select().from(t.partidos).where(eq(t.partidos.id, destino.partidoId));
      if (sigP.fichaCompletada || sigP.estado === "finalizado" || sigP.estado === "en_curso") {
        throw new EliminatoriaError(
          `Con este resultado avanza otro equipo, pero su partido de ${nombreRonda(d.ronda)} ya se jugó. El ganador de esta llave ya no se puede cambiar`);
      }
      await tx.update(t.partidos).set({ [columna]: d.equipoId, updatedAt: new Date() }).where(eq(t.partidos.id, sigP.id));
    }
    await tx.update(t.eliminatoriaLlaves).set({ [columna]: d.equipoId }).where(eq(t.eliminatoriaLlaves.id, destino.id));
    await crearPartidoDeLlave(tx, destino.id);
  }
}

/** Cuadro para la API pública: sin ids internos de cancha y árbitro. */
export async function llavesPublicas(torneoId: string) {
  return (await cargarLlaves(torneoId)).map((l) => ({
    ronda: l.ronda, orden: l.orden, partidoId: l.partidoId, local: l.local, visitante: l.visitante,
    fecha: l.fecha, hora: l.hora, cancha: l.cancha, estado: l.estado,
    golesLocal: l.golesLocal, golesVisitante: l.golesVisitante,
    penalesLocal: l.penalesLocal, penalesVisitante: l.penalesVisitante, ganador: l.ganador,
  }));
}
