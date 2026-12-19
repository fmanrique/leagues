import { Icono } from "@/components/Icono";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getLigaPublica, getEquiposPublicos, getTorneoDefault,
  getPartidosPublicos, getPlantillaPublica, getStatsJugadoresEquipo, getEventosPartidos,
} from "@/lib/public-data";
import { computeStandings } from "@/lib/stats";
import { hoyMexico } from "@/lib/format";
import { resolverVideos, ahoraMexico } from "@/lib/videos-publicos";
import { JugadorFoto, MatchCard, SectionTitle, TeamMark } from "@/components/public/shared";

export const revalidate = 60;

const RAMA_LABEL: Record<string, string> = {
  varonil: "Varonil",
  femenil: "Femenil",
  mixto: "Mixto",
};

async function getEquipoDeLiga(slug: string, equipoId: string) {
  const liga = await getLigaPublica(slug);
  if (!liga) return null;
  const equipos = await getEquiposPublicos(liga.id);
  const equipo = equipos.find((e) => e.id === equipoId);
  if (!equipo) return null;
  return { liga, equipo };
}

export async function generateMetadata({ params }: {
  params: Promise<{ liga: string; equipoId: string }>;
}): Promise<Metadata> {
  const { liga: slug, equipoId } = await params;
  const data = await getEquipoDeLiga(slug, equipoId);
  if (!data) return {};
  return { title: data.equipo.nombre };
}

export default async function EquipoDetallePage({ params, searchParams }: {
  params: Promise<{ liga: string; equipoId: string }>;
  searchParams: Promise<{ torneo?: string }>;
}) {
  const [{ liga: slug, equipoId }, { torneo: torneoParam }] = await Promise.all([params, searchParams]);
  const data = await getEquipoDeLiga(slug, equipoId);
  if (!data) notFound();
  const { liga, equipo } = data;

  // Respeta el torneo que el visitante está viendo (p. ej. uno del archivo)
  const torneo = await getTorneoDefault(liga.id, torneoParam);
  const [plantilla, tabla, partidos, statsJug] = await Promise.all([
    getPlantillaPublica(equipo.id),
    torneo ? computeStandings(torneo.id) : Promise.resolve([]),
    torneo ? getPartidosPublicos(torneo.id) : Promise.resolve([]),
    torneo ? getStatsJugadoresEquipo(torneo.id, equipo.id) : Promise.resolve(null),
  ]);

  const fila = tabla.find((r) => r.equipoId === equipo.id);
  const posicion = fila?.posicion || null; // 0 = eliminación directa, sin tabla
  const partidosEquipo = partidos.filter(
    (p) => p.local.id === equipo.id || p.visitante.id === equipo.id,
  );
  // Video de los partidos ya jugados (aunque falte capturar el resultado)
  const ahora = ahoraMexico();
  const pendiente = (p: (typeof partidos)[number]) =>
    p.estado !== "finalizado" && p.estado !== "cancelado" && `${p.fecha} ${p.hora}` <= ahora;
  const [videos, eventos] = await Promise.all([
    resolverVideos(liga, partidosEquipo, hoyMexico()),
    getEventosPartidos(partidosEquipo.filter((p) => p.estado === "finalizado").map((p) => p.id)),
  ]);

  // Goles y tarjetas por jugador en el torneo que se está viendo
  const deJugador = (id: string) => statsJug?.stats.get(id) ?? { goles: 0, amarillas: 0, rojas: 0 };
  const maxGoles = Math.max(0, ...plantilla.map((j) => deJugador(j.id).goles));
  // Goles a favor que no tienen jugador (triunfos por default)
  const golesSinJugador = fila && statsJug ? Math.max(0, fila.gf - statsJug.golesConJugador) : 0;

  const stats = fila
    ? [
        { label: "JJ", valor: fila.pj },
        { label: "G", valor: fila.pg },
        { label: "E", valor: fila.pe },
        { label: "P", valor: fila.pp },
        { label: "GF", valor: fila.gf },
        { label: "GC", valor: fila.gc },
        ...(posicion ? [{ label: "Pts", valor: fila.pts, destacado: true }] : []),
      ]
    : [];

  return (
    <div className="space-y-10">
      {/* Header del equipo */}
      <section className="bg-white rounded-2xl border border-ink-200 shadow-sm p-5 md:p-8">
        <div className="flex max-sm:flex-wrap items-center gap-x-4 gap-y-3 md:gap-6">
          <TeamMark equipo={equipo} size={72} />
          <div className="min-w-0 flex-1">
            <h1 className="brand-title text-2xl md:text-3xl text-ink-900 leading-tight">
              {equipo.nombre}
            </h1>
            <p className="text-sm text-ink-500 mt-1">
              {RAMA_LABEL[equipo.rama] ?? equipo.rama}
              {torneo && fila && posicion ? ` · ${posicion}° ${fila.grupo ? `del grupo ${fila.grupo} ` : ""}en ${torneo.nombre}` : ""}
            </p>
          </div>
          <Link
            href={`/${slug}/equipos`}
            className="text-sm font-bold hover:underline max-sm:order-first max-sm:basis-full"
            style={{ color: "var(--lg-primario)" }}
          >
            <Icono nombre="flecha-izq" /> Todos los equipos
          </Link>
        </div>

        {stats.length > 0 && (
          <div className="grid grid-cols-7 gap-1 sm:gap-2 mt-5 sm:mt-6">
            {stats.map((s) => (
              <div
                key={s.label}
                className="rounded-lg border border-ink-100 bg-ink-50 px-1 sm:px-2 py-2.5 text-center"
                style={s.destacado
                  ? { backgroundColor: "color-mix(in srgb, var(--lg-acento) 10%, transparent)" }
                  : undefined}
              >
                <p
                  className="brand-title text-xl leading-none"
                  style={{ color: s.destacado ? "var(--lg-primario)" : undefined }}
                >
                  {s.valor}
                </p>
                <p className="text-[10px] uppercase tracking-wider text-ink-500 mt-1">{s.label}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        {/* Plantilla */}
        <section>
          <SectionTitle>Plantilla</SectionTitle>
          {plantilla.length === 0 ? (
            <p className="text-ink-500 text-sm bg-white rounded-xl border border-ink-200 p-6 text-center">
              Plantilla no publicada
            </p>
          ) : (
            <div className="bg-white rounded-xl border border-ink-200 shadow-sm overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-ink-100 text-left text-[11px] uppercase tracking-wider text-ink-500">
                    <th className="px-2 sm:px-4 py-3 font-semibold w-10 sm:w-12 text-center">#</th>
                    <th className="px-2 sm:px-3 py-3 font-semibold">Jugador</th>
                    <th className="px-3 py-3 font-semibold hidden sm:table-cell">Posición</th>
                    <th className="px-2 py-3 font-semibold text-center" title="Goles">Goles</th>
                    <th className="px-2 py-3 font-semibold text-center" title="Tarjetas amarillas">
                      <span className="inline-block w-2.5 h-3.5 rounded-sm bg-amber-400 align-middle" />
                      <span className="sr-only">Amarillas</span>
                    </th>
                    <th className="px-2 pr-4 py-3 font-semibold text-center" title="Tarjetas rojas">
                      <span className="inline-block w-2.5 h-3.5 rounded-sm bg-red-600 align-middle" />
                      <span className="sr-only">Rojas</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {plantilla.map((j) => {
                    const st = deJugador(j.id);
                    const goleador = maxGoles > 0 && st.goles === maxGoles;
                    return (
                    <tr key={j.id}>
                      <td className="px-2 sm:px-4 py-2.5 text-center font-bold" style={{ color: "var(--lg-primario)" }}>
                        {j.numero ?? "—"}
                      </td>
                      <td className="px-2 sm:px-3 py-2 font-semibold text-ink-900">
                        <Link href={`/${slug}/jugadores/${j.id}`} className="flex items-center gap-2.5 hover:underline min-w-0">
                          <JugadorFoto nombre={`${j.nombre} ${j.apellidoPaterno}`} fotoUrl={j.fotoUrl} color={equipo.colorLocal} size={30} />
                          <span className="break-words min-w-0">
                            {`${j.nombre} ${j.apellidoPaterno}`.trim()}
                            {goleador && <Icono nombre="balon" titulo="Máximo goleador del equipo" className="ml-1.5 text-ink-700" />}
                          </span>
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 text-ink-600 capitalize hidden sm:table-cell">{j.posicion || "—"}</td>
                      <td className={`px-2 py-2.5 text-center ${goleador ? "font-black" : st.goles ? "font-semibold text-ink-900" : "text-ink-300"}`}
                        style={goleador ? { color: "var(--lg-primario)" } : undefined}>
                        {st.goles}
                      </td>
                      <td className={`px-2 py-2.5 text-center ${st.amarillas ? "text-ink-800" : "text-ink-300"}`}>{st.amarillas}</td>
                      <td className={`px-2 pr-4 py-2.5 text-center ${st.rojas ? "text-ink-800" : "text-ink-300"}`}>{st.rojas}</td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
              {(torneo || golesSinJugador > 0) && (
                <p className="px-4 py-2.5 border-t border-ink-100 text-xs text-ink-500">
                  {torneo && <>Goles y tarjetas en {torneo.nombre}.</>}
                  {golesSinJugador > 0 && (
                    <> {golesSinJugador === 1 ? "1 gol" : `${golesSinJugador} goles`} por default sin jugador (cuentan en GF, no en el goleo).</>
                  )}
                </p>
              )}
            </div>
          )}
        </section>

        {/* Partidos del torneo */}
        <section>
          <SectionTitle>{torneo ? `Partidos · ${torneo.nombre}` : "Partidos"}</SectionTitle>
          {partidosEquipo.length === 0 ? (
            <p className="text-ink-500 text-sm bg-white rounded-xl border border-ink-200 p-6 text-center">
              Sin partidos en el torneo actual
            </p>
          ) : (
            <div className="space-y-3">
              {partidosEquipo.map((p) => (
                <MatchCard key={p.id} p={p} slug={slug} videoUrl={videos.get(p.id)} eventos={eventos.get(p.id)} pendiente={pendiente(p)} />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
