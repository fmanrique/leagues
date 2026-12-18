import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icono, TarjetaIcono } from "@/components/Icono";
import { getLigaPublica, getJugadorPublico, getProximoPartidoEquipo } from "@/lib/public-data";
import { hoyMexico, nombreCompleto } from "@/lib/format";
import { JugadorFoto, MatchCard, SectionTitle, TeamMark } from "@/components/public/shared";

export const revalidate = 60;

async function cargar(slug: string, jugadorId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(jugadorId)) return null;
  const liga = await getLigaPublica(slug);
  if (!liga) return null;
  const jugador = await getJugadorPublico(liga.id, jugadorId);
  return jugador ? { liga, jugador } : null;
}

export async function generateMetadata({ params }: {
  params: Promise<{ liga: string; jugadorId: string }>;
}): Promise<Metadata> {
  const { liga: slug, jugadorId } = await params;
  const data = await cargar(slug, jugadorId);
  if (!data) return {};
  return { title: `${nombreCompleto(data.jugador)} · ${data.jugador.equipoNombre}` };
}

export default async function JugadorPage({ params }: {
  params: Promise<{ liga: string; jugadorId: string }>;
}) {
  const { liga: slug, jugadorId } = await params;
  const data = await cargar(slug, jugadorId);
  if (!data) notFound();
  const { jugador: j } = data;
  const nombre = nombreCompleto(j);
  const proximo = await getProximoPartidoEquipo(data.liga.id, j.equipoId, hoyMexico());
  const total = j.historial.reduce(
    (acc, h) => ({ goles: acc.goles + h.goles, amarillas: acc.amarillas + h.amarillas, rojas: acc.rojas + h.rojas }),
    { goles: 0, amarillas: 0, rojas: 0 },
  );
  const stats = [
    { label: "Goles", valor: total.goles, destacado: true },
    { label: "Amarillas", valor: total.amarillas },
    { label: "Rojas", valor: total.rojas },
    { label: "Torneos", valor: j.historial.length },
  ];

  return (
    <div className="space-y-10">
      <section className="bg-white rounded-2xl border border-ink-200 shadow-sm p-5 md:p-8">
        <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-5 md:gap-7 max-sm:text-center">
          <JugadorFoto nombre={nombre} fotoUrl={j.fotoUrl} color={j.equipoColor} size={112} />
          <div className="min-w-0 flex-1">
            <h1 className="brand-title text-2xl md:text-3xl text-ink-900 leading-tight break-words">
              {j.numero != null && <span className="mr-2" style={{ color: "var(--lg-primario)" }}>#{j.numero}</span>}
              {nombre}
            </h1>
            <Link href={`/${slug}/equipos/${j.equipoId}`}
              className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-ink-700 hover:underline">
              <TeamMark equipo={{ id: j.equipoId, nombre: j.equipoNombre, colorLocal: j.equipoColor, logoUrl: j.equipoLogoUrl }} size={24} />
              {j.equipoNombre}
            </Link>
            {j.posicion && <p className="text-sm text-ink-500 mt-1 capitalize">{j.posicion}</p>}
          </div>
        </div>
        <div className="grid grid-cols-4 gap-2 mt-6">
          {stats.map((s) => (
            <div key={s.label} className="rounded-xl border border-ink-100 px-2 py-3 text-center"
              style={s.destacado ? { backgroundColor: "color-mix(in srgb, var(--lg-acento) 10%, transparent)" } : undefined}>
              <p className="brand-title text-xl leading-none" style={{ color: s.destacado ? "var(--lg-primario)" : undefined }}>{s.valor}</p>
              <p className="text-[10px] uppercase tracking-wider text-ink-500 mt-1">{s.label}</p>
            </div>
          ))}
        </div>
      </section>

      {proximo && (
        <section>
          <SectionTitle>Próximo partido <span className="text-ink-400 font-semibold text-base">· {proximo.torneo}</span></SectionTitle>
          <MatchCard p={proximo} slug={slug} torneoId={proximo.torneoId} destacado />
        </section>
      )}

      <section>
        <SectionTitle>Por torneo</SectionTitle>
        {j.historial.length === 0 ? (
          <p className="text-ink-500 text-sm bg-white rounded-xl border border-ink-200 p-6 text-center">
            Aún sin goles ni tarjetas registrados
          </p>
        ) : (
          <div className="bg-white rounded-xl border border-ink-200 shadow-sm overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink-100 text-left text-[11px] uppercase tracking-wider text-ink-500">
                  <th className="px-4 py-3 font-semibold">Torneo</th>
                  <th className="px-2 py-3 font-semibold text-center">Goles</th>
                  <th className="px-2 py-3 text-center"><TarjetaIcono tipo="amarilla" /><span className="sr-only">Amarillas</span></th>
                  <th className="px-2 pr-4 py-3 text-center"><TarjetaIcono tipo="roja" /><span className="sr-only">Rojas</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {j.historial.map((h) => (
                  <tr key={h.torneoId}>
                    <td className="px-4 py-2.5">
                      <Link href={`/${slug}/goleo?torneo=${h.torneoId}`} className="font-semibold text-ink-900 hover:underline">{h.torneo}</Link>
                      {h.estado === "en_curso" && <span className="ml-2 text-[10px] uppercase tracking-wider font-bold" style={{ color: "var(--lg-primario)" }}>En curso</span>}
                    </td>
                    <td className={`px-2 py-2.5 text-center ${h.goles ? "font-bold text-ink-900" : "text-ink-300"}`}>{h.goles}</td>
                    <td className={`px-2 py-2.5 text-center ${h.amarillas ? "text-ink-800" : "text-ink-300"}`}>{h.amarillas}</td>
                    <td className={`px-2 pr-4 py-2.5 text-center ${h.rojas ? "text-ink-800" : "text-ink-300"}`}>{h.rojas}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="flex flex-wrap justify-between gap-3 text-sm font-bold" style={{ color: "var(--lg-primario)" }}>
        <Link href={`/${slug}/equipos/${j.equipoId}`} className="hover:underline"><Icono nombre="flecha-izq" /> {j.equipoNombre}</Link>
        <Link href={`/${slug}/jugadores`} className="hover:underline">Buscar otro jugador <Icono nombre="flecha-der" /></Link>
      </div>
    </div>
  );
}
