import { Fragment } from "react";
import { Icono } from "@/components/Icono";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getLigaPublica, getTorneoDefault, getPartidosPublicos, getEventosPartidos } from "@/lib/public-data";
import { hoyMexico } from "@/lib/format";
import { computeStandings, computeGoleadores } from "@/lib/stats";
import { resolverVideos, ahoraMexico } from "@/lib/videos-publicos";
import { JugadorFoto, MatchCard, SectionTitle, TeamMark } from "@/components/public/shared";
import { esDirecta, etiquetaDeJornada, podio } from "@/lib/eliminatoria";
import { cargarLlaves } from "@/lib/eliminatoria-data";

export default async function LigaHome({ params, searchParams }: {
  params: Promise<{ liga: string }>;
  searchParams: Promise<{ torneo?: string }>;
}) {
  const { liga: slug } = await params;
  const { torneo: torneoParam } = await searchParams;
  const liga = await getLigaPublica(slug);
  if (!liga) notFound();

  const torneo = await getTorneoDefault(liga.id, torneoParam);
  if (!torneo) {
    return (
      <p className="text-center py-20 text-ink-500">
        Esta liga aún no tiene torneos publicados.
      </p>
    );
  }

  const [partidos, tabla, goleo] = await Promise.all([
    getPartidosPublicos(torneo.id),
    computeStandings(torneo.id),
    computeGoleadores(torneo.id, 5),
  ]);

  const hoy = hoyMexico();
  const ahora = ahoraMexico();
  // Ya se jugó (o está en juego): finalizado, o su fecha y hora ya pasaron
  const yaJugado = (p: (typeof partidos)[number]) =>
    p.estado === "finalizado" || (p.estado !== "cancelado" && `${p.fecha} ${p.hora}` <= ahora);

  // Jornada actual: la más alta con al menos la mitad de sus partidos con
  // resultado. Así un partido adelantado de una jornada futura no desplaza a
  // la jornada en curso en "Últimos resultados".
  const porJornada = new Map<number, { total: number; finalizados: number }>();
  for (const p of partidos) {
    if (p.estado === "cancelado") continue;
    const j = porJornada.get(p.jornada) ?? { total: 0, finalizados: 0 };
    j.total++;
    if (p.estado === "finalizado") j.finalizados++;
    porJornada.set(p.jornada, j);
  }
  const conResultados = [...porJornada.entries()].filter(([, j]) => j.finalizados > 0 && j.finalizados * 2 >= j.total);
  const finalizados = partidos.filter((p) => p.estado === "finalizado");
  const jornadaActual = conResultados.length
    ? Math.max(...conResultados.map(([n]) => n))
    : finalizados[finalizados.length - 1]?.jornada;
  const jugados = partidos.filter(yaJugado);
  // Últimos resultados: la jornada actual completa (con los que esperan
  // resultado) y, aparte, los partidos adelantados de jornadas futuras
  const recientes = jornadaActual != null ? jugados.filter((p) => p.jornada === jornadaActual) : [];
  const adelantados = jornadaActual != null
    ? partidos.filter((p) => p.estado === "finalizado" && p.jornada > jornadaActual)
    : [];

  // Siguiente jornada COMPLETA: la del primer partido programado por venir
  // (si ya no hay futuros, la del primer programado pendiente)
  const enRecientes = new Set(recientes.map((p) => p.id));
  const programados = partidos.filter((p) => p.estado === "programado" && !enRecientes.has(p.id));
  const anclaProx = programados.find((p) => p.fecha >= hoy) ?? programados[0];
  const proximosFallback = anclaProx
    ? programados.filter((p) => p.jornada === anclaProx.jornada)
    : [];
  // Con grupos no hay un líder general: cada grupo tiene el suyo
  const conGrupos = tabla.some((r) => r.grupo);
  const { campeon } = podio(await cargarLlaves(torneo.id));
  const directa = esDirecta(torneo);
  const lider = conGrupos || directa ? undefined : tabla[0];

  // Link al video de lo que ya se jugó, aunque falte capturar el resultado.
  // Solo aquí y en el perfil del equipo: los videos viven ~1 semana.
  const [videos, eventos] = await Promise.all([
    resolverVideos(liga, [...recientes, ...adelantados, ...proximosFallback.filter(yaJugado)], hoy),
    // Goleadores y tarjetas de los resultados que se muestran
    getEventosPartidos([...recientes, ...adelantados].filter((p) => p.estado === "finalizado").map((p) => p.id)),
  ]);
  const pendiente = (p: (typeof partidos)[number]) => p.estado !== "finalizado" && yaJugado(p);

  return (
    <div className="space-y-10">
      {/* Hero del torneo */}
      <section
        className="rounded-2xl p-6 md:p-8 text-white relative overflow-hidden"
        style={{ backgroundColor: "var(--lg-secundario)" }}
      >
        <div
          className="absolute -right-16 -top-16 w-64 h-64 rounded-full opacity-20"
          style={{ backgroundColor: "var(--lg-primario)" }}
        />
        <div
          className="absolute -right-4 bottom-[-4rem] w-40 h-40 rounded-full opacity-15"
          style={{ backgroundColor: "var(--lg-acento)" }}
        />
        {/* Logo DE-SPORTS discreto en la esquina inferior derecha */}
        <Image
          src="/brand/logo-blanco.png"
          alt="DE-SPORTS — Juega hoy, revívelo siempre"
          width={160}
          height={34}
          className="absolute right-4 bottom-4 md:right-6 md:bottom-5 w-24 md:w-32 h-auto opacity-90"
        />
        <div className="relative pb-8 md:pb-0 md:pr-40">
          <p className="text-xs font-bold uppercase tracking-widest mb-1" style={{ color: "var(--lg-acento)" }}>
            {torneo.estado === "en_curso" ? "Torneo en curso" : "Torneo finalizado"}
          </p>
          <h1 className="brand-title text-3xl md:text-4xl mb-4">{torneo.nombre}</h1>
          <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm text-white/85">
            <span><strong className="text-white">{tabla.length}</strong> equipos</span>
            <span><strong className="text-white">{partidos.filter((p) => p.estado === "finalizado").length}</strong> partidos jugados</span>
            <span>
              <strong className="text-white">
                {partidos.reduce((s, p) => s + (p.golesLocal ?? 0) + (p.golesVisitante ?? 0), 0)}
              </strong>{" "}
              goles
            </span>
            {campeon && (
              <span className="flex items-center gap-1.5">
                <Icono nombre="trofeo" /> Campeón: <TeamMark equipo={{ id: campeon.id, nombre: campeon.nombre, colorLocal: campeon.color, logoUrl: campeon.logoUrl }} size={20} />
                <Link href={`/${slug}/equipos/${campeon.id}?torneo=${torneo.id}`} className="font-bold text-white hover:underline">{campeon.nombre}</Link>
              </span>
            )}
            {lider && lider.pj > 0 && (
              <span className="flex items-center gap-1.5">
                Líder: <TeamMark equipo={{ id: lider.equipoId, nombre: lider.nombre, colorLocal: lider.color, logoUrl: lider.logoUrl }} size={20} />
                <Link href={`/${slug}/equipos/${lider.equipoId}?torneo=${torneo.id}`} className="font-bold text-white hover:underline">{lider.nombre}</Link>
              </span>
            )}
          </div>
        </div>
      </section>

      <div className="grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-10 min-w-0">
          <section>
            <SectionTitle
              action={<Link href={`/${slug}/calendario?torneo=${torneo.id}`} className="text-sm font-bold hover:underline" style={{ color: "var(--lg-primario)" }}>Ver calendario <Icono nombre="flecha-der" /></Link>}
            >
              {proximosFallback.length > 0 && proximosFallback[0].fecha < hoy ? "Partidos pendientes" : "Próximos partidos"}{proximosFallback.length > 0 && <span className="text-ink-400 font-semibold text-base"> · {etiquetaDeJornada(partidos, proximosFallback[0].jornada, true)}</span>}
            </SectionTitle>
            {proximosFallback.length === 0 ? (
              <p className="text-ink-500 text-sm bg-white rounded-xl border border-ink-200 p-6 text-center">Sin partidos programados</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {proximosFallback.map((p) => (
                  <MatchCard key={p.id} p={p} slug={slug} torneoId={torneo.id} videoUrl={videos.get(p.id)} pendiente={pendiente(p)} />
                ))}
              </div>
            )}
          </section>

          <section>
            <SectionTitle>
              Últimos resultados{recientes.length > 0 && <span className="text-ink-400 font-semibold text-base"> · {etiquetaDeJornada(partidos, recientes[0].jornada, true)}</span>}
            </SectionTitle>
            {recientes.length === 0 ? (
              <p className="text-ink-500 text-sm bg-white rounded-xl border border-ink-200 p-6 text-center">Aún no hay resultados</p>
            ) : (
              <div className="space-y-6">
                <div className="space-y-3">
                  {recientes.map((p) => (
                    <MatchCard key={p.id} p={p} slug={slug} torneoId={torneo.id} videoUrl={videos.get(p.id)} pendiente={pendiente(p)} eventos={eventos.get(p.id)} />
                  ))}
                </div>
                {/* Adelantados: aparte y agrupados por su jornada */}
                {[...new Set(adelantados.map((p) => p.jornada))].map((j) => (
                  <div key={j} className="pt-5 border-t border-ink-200">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-ink-500 mb-3">
                      Adelantados <span className="text-ink-400">· {etiquetaDeJornada(partidos, j, true)}</span>
                    </h3>
                    <div className="space-y-3">
                      {adelantados.filter((p) => p.jornada === j).map((p) => (
                        <MatchCard key={p.id} p={p} slug={slug} torneoId={torneo.id} videoUrl={videos.get(p.id)} nota="Adelantado" eventos={eventos.get(p.id)} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="space-y-10">
          {directa && (
            <section>
              <SectionTitle>Llave de juegos</SectionTitle>
              <Link href={`/${slug}/eliminatoria?torneo=${torneo.id}`}
                className="flex items-center gap-3 bg-white rounded-xl border border-ink-200 shadow-sm p-4 hover:shadow-md transition-shadow">
                <Icono nombre="trofeo" className="text-2xl text-amber-500 shrink-0" />
                <span className="flex-1 text-sm text-ink-600"><strong className="block text-ink-900">Eliminación directa</strong>Mira todos los cruces, de la primera ronda a la final.</span>
                <span style={{ color: "var(--lg-primario)" }}><Icono nombre="flecha-der" /></span>
              </Link>
            </section>
          )}
          {!directa && <section>
            <SectionTitle
              action={<Link href={`/${slug}/tabla?torneo=${torneo.id}`} className="text-sm font-bold hover:underline" style={{ color: "var(--lg-primario)" }}>Completa <Icono nombre="flecha-der" /></Link>}
            >
              Tabla
            </SectionTitle>
            <div className="bg-white rounded-xl border border-ink-200 shadow-sm overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wider text-ink-500 border-b border-ink-100">
                    <th className="px-3 py-2.5 font-semibold">#</th>
                    <th className="px-2 py-2.5 font-semibold">Equipo</th>
                    <th className="px-2 py-2.5 font-semibold text-center">JJ</th>
                    <th className="px-3 py-2.5 font-semibold text-center">Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {tabla.map((r, i) => (
                    <Fragment key={r.equipoId}>
                    {conGrupos && r.grupo !== tabla[i - 1]?.grupo && (
                      <tr className="bg-ink-50">
                        <td colSpan={4} className="px-3 py-1.5 text-xs font-bold uppercase tracking-wider" style={{ color: "var(--lg-primario)" }}>
                          Grupo {r.grupo}
                        </td>
                      </tr>
                    )}
                    <tr>
                      <td className="px-3 py-2 font-bold text-ink-400">{r.posicion}</td>
                      <td className="px-2 py-2">
                        <span className="flex items-center gap-2">
                          <TeamMark equipo={{ id: r.equipoId, nombre: r.nombre, colorLocal: r.color, logoUrl: r.logoUrl }} size={24} />
                          <Link href={`/${slug}/equipos/${r.equipoId}?torneo=${torneo.id}`} className="font-semibold text-ink-900 truncate hover:underline">{r.nombre}</Link>
                        </span>
                      </td>
                      <td className="px-2 py-2 text-center text-ink-600">{r.pj}</td>
                      <td className="px-3 py-2 text-center font-bold" style={{ color: "var(--lg-primario)" }}>{r.pts}</td>
                    </tr>
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </section>}

          <section>
            <SectionTitle
              action={<Link href={`/${slug}/goleo?torneo=${torneo.id}`} className="text-sm font-bold hover:underline" style={{ color: "var(--lg-primario)" }}>Completo <Icono nombre="flecha-der" /></Link>}
            >
              Goleo
            </SectionTitle>
            <ol className="bg-white rounded-xl border border-ink-200 shadow-sm divide-y divide-ink-100">
              {goleo.length === 0 && <li className="px-4 py-8 text-center text-sm text-ink-400">Sin goles registrados</li>}
              {goleo.map((g, i) => (
                <li key={g.jugadorId} className="flex items-center gap-3 px-4 py-2.5">
                  <span className={`w-5 text-center font-bold ${i === 0 ? "" : "text-ink-400"}`} style={i === 0 ? { color: "var(--lg-primario)" } : undefined}>
                    {i + 1}
                  </span>
                  <JugadorFoto nombre={g.nombre} fotoUrl={g.fotoUrl} color={g.equipoColor} size={i === 0 ? 40 : 30} />
                  <span className="flex-1 min-w-0">
                    <Link href={`/${slug}/jugadores/${g.jugadorId}`} className="block text-sm font-semibold text-ink-900 truncate hover:underline">{g.nombre}</Link>
                    <Link href={`/${slug}/equipos/${g.equipoId}?torneo=${torneo.id}`} className="block text-xs text-ink-500 truncate hover:underline">{g.equipo}</Link>
                  </span>
                  <span className="font-bold" style={{ color: "var(--lg-primario)" }}>{g.goles}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
