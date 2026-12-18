import { sql } from "drizzle-orm";
import { db } from "@/db";

// Súbelo cuando cambie el diseño de las imágenes: invalida todas las versiones
const DISENO = 8;

/**
 * Versión de los datos que pintan las imágenes compartibles de un torneo
 * (rol, tabla, goleo): cambia cuando se captura un resultado, se mueve un
 * partido, o cambian equipos, jugadores, árbitros, canchas, el torneo o la
 * personalización de la liga. Va en la URL de la imagen (?v=) para que el CDN
 * la guarde hasta que algo cambie.
 */
export async function versionImagenes(ligaId: string, torneoId: string): Promise<string> {
  const rows = await db.execute<{ v: string | null }>(sql`
    select concat_ws('-',
      (select extract(epoch from max(updated_at))::bigint || ':' || count(*) from partidos where torneo_id = ${torneoId}),
      (select extract(epoch from max(updated_at))::bigint || ':' || count(*) from equipos where liga_id = ${ligaId}),
      (select extract(epoch from max(j.updated_at))::bigint || ':' || count(*) from jugadores j join equipos e on e.id = j.equipo_id where e.liga_id = ${ligaId}),
      (select extract(epoch from max(updated_at))::bigint from arbitros where liga_id = ${ligaId}),
      (select extract(epoch from max(updated_at))::bigint from canchas where liga_id = ${ligaId}),
      (select md5(string_agg(concat_ws(',', partido_id, equipo_local_id, equipo_visitante_id, fecha, hora, cancha_id), ';' order by ronda, orden)) from eliminatoria_llaves where torneo_id = ${torneoId}),
      (select extract(epoch from updated_at)::bigint from torneos where id = ${torneoId}),
      (select extract(epoch from updated_at)::bigint from ligas where id = ${ligaId})
    ) as v
  `);
  const crudo = `${DISENO}|${rows[0]?.v ?? ""}`;
  // Hash corto y estable (FNV-1a) para no exponer marcas de tiempo en la URL
  let h = 0x811c9dc5;
  for (let i = 0; i < crudo.length; i++) {
    h ^= crudo.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
