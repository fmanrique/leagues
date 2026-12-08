import { getCanchasDesports } from "@/lib/public-data";
import { fetchScheduleDesports, slotDePartido, videoVigente } from "@/lib/desports";

interface PartidoConVideo {
  id: string;
  fecha: string;
  hora: string;
  estado: string;
  cancha: string | null;
  videoUrl: string | null;
}

/** "YYYY-MM-DD HH:MM" de ahora en la Ciudad de México. */
export function ahoraMexico(): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Mexico_City",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date()).map((x) => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/**
 * Link al video de cada partido que ya se jugó (con o sin resultado
 * capturado). La URL manual del partido tiene prioridad; sin ella se resuelve
 * con el horario de cámaras DE-SPORTS, solo dentro de la vida del video
 * (~1 semana) y una vez que el partido ya empezó.
 */
export async function resolverVideos(
  liga: { id: string; desportsLigaId: string | null },
  partidos: PartidoConVideo[],
  hoy: string
): Promise<Map<string, string>> {
  const videos = new Map<string, string>();
  const ahora = ahoraMexico();
  const yaEmpezo = (p: PartidoConVideo) => `${p.fecha} ${p.hora}` <= ahora;
  const candidatos = partidos.filter((p) => p.estado !== "cancelado" && yaEmpezo(p));

  for (const p of candidatos) {
    if (p.videoUrl) videos.set(p.id, p.videoUrl);
  }
  const faltantes = candidatos.filter((p) => !videos.has(p.id) && videoVigente(p.fecha, hoy));
  if (!liga.desportsLigaId || !faltantes.length) return videos;

  const [schedule, courts] = await Promise.all([
    fetchScheduleDesports(liga.desportsLigaId),
    getCanchasDesports(liga.id),
  ]);
  if (!schedule) return videos;
  for (const p of faltantes) {
    if (!p.cancha) continue;
    const slot = slotDePartido(schedule.slots, {
      fecha: p.fecha,
      hora: p.hora,
      desportsCourt: courts.get(p.cancha) ?? null,
    });
    if (slot) videos.set(p.id, slot.url);
  }
  return videos;
}
