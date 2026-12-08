import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, tables as t } from "@/db";

/**
 * Congela la plantilla de cada equipo de un torneo (al finalizarlo).
 * - Primera vez: todos los jugadores activos y aprobados de sus equipos, más
 *   quien haya anotado o recibido tarjeta con cada equipo en el torneo.
 * - Si ya tenía plantilla (se reabrió y se vuelve a cerrar): solo se suman los
 *   jugadores de goles/tarjetas nuevos; NO la plantilla actual, que puede
 *   tener jugadores que llegaron mucho después.
 */
export async function congelarPlantilla(torneoId: string) {
  const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(t.torneoJugadores).where(eq(t.torneoJugadores.torneoId, torneoId));

  if (n === 0) {
    const equipos = (await db.select({ id: t.torneoEquipos.equipoId }).from(t.torneoEquipos)
      .where(eq(t.torneoEquipos.torneoId, torneoId))).map((e) => e.id);
    if (equipos.length) {
      const actuales = await db.select({ jugadorId: t.jugadores.id, equipoId: t.jugadores.equipoId })
        .from(t.jugadores)
        .where(and(inArray(t.jugadores.equipoId, equipos), eq(t.jugadores.activo, true), eq(t.jugadores.aprobado, true)));
      if (actuales.length) {
        await db.insert(t.torneoJugadores)
          .values(actuales.map((j) => ({ torneoId, equipoId: j.equipoId, jugadorId: j.jugadorId })))
          .onConflictDoNothing();
      }
    }
  }

  // Quien jugó con cada equipo en este torneo, aunque hoy esté en otro o de baja
  await db.execute(sql`
    INSERT INTO torneo_jugadores (torneo_id, equipo_id, jugador_id)
    SELECT DISTINCT ${torneoId}::uuid, e.equipo_id, e.jugador_id
    FROM (SELECT partido_id, equipo_id, jugador_id FROM goles
          UNION SELECT partido_id, equipo_id, jugador_id FROM tarjetas) e
    JOIN partidos p ON p.id = e.partido_id
    WHERE p.torneo_id = ${torneoId}::uuid
    ON CONFLICT DO NOTHING`);
}

/** Torneos (de la lista) que ya tienen plantilla congelada. */
export async function torneosConPlantilla(torneoIds: string[]): Promise<Set<string>> {
  if (!torneoIds.length) return new Set();
  const rows = await db.selectDistinct({ id: t.torneoJugadores.torneoId }).from(t.torneoJugadores)
    .where(inArray(t.torneoJugadores.torneoId, torneoIds));
  return new Set(rows.map((r) => r.id));
}

/** Si el torneo tiene plantilla guardada, le suma estos jugadores (con su equipo). */
export async function sumarAPlantilla(torneoId: string, jugadores: { jugadorId: string; equipoId: string }[]) {
  if (!jugadores.length) return;
  if (!(await torneosConPlantilla([torneoId])).size) return;
  await db.insert(t.torneoJugadores)
    .values(jugadores.map((j) => ({ torneoId, equipoId: j.equipoId, jugadorId: j.jugadorId })))
    .onConflictDoNothing();
}
