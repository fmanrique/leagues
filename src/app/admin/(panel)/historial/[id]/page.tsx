import { Fragment } from "react";
import { Icono } from "@/components/Icono";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, count, eq, max, min, ne, sql } from "drizzle-orm";
import { db, tables as t } from "@/db";
import { requirePanelUser } from "@/lib/authz";
import { computeStandings, computeGoleadores, computeTarjetas } from "@/lib/stats";
import { cargarFichas } from "@/lib/fichas-data";
import { fmtFechaCorta } from "@/lib/format";
import { RAMA } from "@/lib/labels";
import { TeamBadge } from "@/components/admin/ui";
import FichaClient from "../../ficha/FichaClient";
import ReabrirTorneo from "@/components/admin/ReabrirTorneo";
import CuadroEliminatoria from "@/components/CuadroEliminatoria";
import { cargarLlaves } from "@/lib/eliminatoria-data";
import { esDirecta, podio } from "@/lib/eliminatoria";

export const metadata: Metadata = { title: "Historial" };

const TABS = [
  ["tabla", "Tabla final"],
  ["goleo", "Goleo y tarjetas"],
  ["resultados", "Resultados"],
  ["equipos", "Equipos"],
  ["eliminatoria", "Eliminatoria"],
] as const;
type Tab = (typeof TABS)[number][0];

export default async function TorneoHistoricoPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ id }, { tab: tabParam }] = await Promise.all([params, searchParams]);
  const { user, ligaId } = await requirePanelUser();
  if (user.rol === "arbitro") redirect("/admin");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const torneo = await db.query.torneos.findFirst({
    where: (tr, { and, eq }) => and(eq(tr.id, id), eq(tr.ligaId, ligaId), eq(tr.estado, "finalizado")),
  });
  if (!torneo) notFound();
  const miEquipo = user.rol === "admin_equipo" ? user.equipoId : null;
  if (user.rol === "admin_equipo") {
    const jugo = miEquipo && await db.query.torneoEquipos.findFirst({
      where: (te, { and, eq }) => and(eq(te.torneoId, id), eq(te.equipoId, miEquipo)),
    });
    if (!jugo) notFound();
  }

  const [tabla, goleo, [rango], llaves] = await Promise.all([
    computeStandings(id),
    computeGoleadores(id, 200),
    db.select({ n: count(), goles: sql<number>`coalesce(sum(${t.partidos.golesLocal} + ${t.partidos.golesVisitante}), 0)::int`, desde: min(t.partidos.fecha), hasta: max(t.partidos.fecha) })
      .from(t.partidos).where(and(eq(t.partidos.torneoId, id), ne(t.partidos.estado, "cancelado"))),
    cargarLlaves(id),
  ]);
  const directa = esDirecta(torneo);
  const tabs = directa
    ? [TABS[4], ...TABS.slice(1, 4)] // sin tabla: la llave va primero
    : TABS.filter(([k]) => k !== "eliminatoria" || llaves.length > 0);
  const tab: Tab = (tabs.find(([k]) => k === tabParam)?.[0]) ?? tabs[0][0];
  // Con grupos el campeón es quien ganó la final
  const conGrupos = tabla.some((r) => r.grupo);
  const campeon = conGrupos || directa ? undefined : tabla.find((r) => !r.retirado);
  const { campeon: campeonFinal, subcampeon, tercero } = podio(llaves);
  const goleador = goleo[0];
  const golesTotales = rango.goles;

  return (
    <div>
      <Link href="/admin/historial" className="text-sm font-semibold text-azul-600 hover:text-azul-800"><Icono nombre="flecha-izq" /> Historial</Link>

      {/* Encabezado del torneo */}
      <section className="mt-3 mb-6 bg-white rounded-2xl border border-ink-200 shadow-sm overflow-hidden">
        <div className="p-5 md:p-7 flex flex-col lg:flex-row gap-6 lg:items-center">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[11px] font-bold uppercase tracking-wider rounded-full bg-ink-100 text-ink-600 px-2.5 py-1">Finalizado</span>
              {user.rol !== "admin_equipo" && <ReabrirTorneo id={id} nombre={torneo.nombre} compacto despues="/admin/ficha" />}
            </div>
            <h2 className="brand-title text-2xl md:text-3xl text-ink-900 mt-2 break-words">{torneo.nombre}</h2>
            <p className="text-sm text-ink-500 mt-1">
              {RAMA[torneo.rama] ?? torneo.rama}
              {" · "}{fmtFechaCorta(rango.desde ?? torneo.fechaInicio)} – {rango.hasta ? fmtFechaCorta(rango.hasta) : "—"} {(rango.hasta ?? torneo.fechaInicio).slice(0, 4)}
            </p>
            <p className="text-sm text-ink-500 mt-0.5">{tabla.length} equipos · {rango.n} partidos · {golesTotales} goles</p>
          </div>
          <div className="grid sm:grid-cols-2 gap-3 lg:min-w-[480px]">
            <div className="rounded-xl bg-lima-500/10 border border-lima-500/30 p-4 flex items-center gap-3">
              <Icono nombre="trofeo" className="text-3xl text-amber-500" />
              {campeonFinal ? (
                <>
                  <TeamBadge nombre={campeonFinal.nombre} color={campeonFinal.color} logoUrl={campeonFinal.logoUrl} size={36} />
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-lima-900">Campeón</span>
                    <span className="block font-bold text-ink-900 truncate">{campeonFinal.nombre}</span>
                    <span className="block text-xs text-ink-500">
                      {subcampeon && `2° ${subcampeon.nombre}`}{tercero && ` · 3° ${tercero.nombre}`}
                    </span>
                  </span>
                </>
              ) : campeon ? (
                <>
                  <TeamBadge nombre={campeon.nombre} color={campeon.color} logoUrl={campeon.logoUrl} size={36} />
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-lima-900">Campeón</span>
                    <span className="block font-bold text-ink-900 truncate">{campeon.nombre}</span>
                    <span className="block text-xs text-ink-500">{campeon.pts} pts · {campeon.pg}G {campeon.pe}E {campeon.pp}P</span>
                  </span>
                </>
              ) : <span className="text-sm text-ink-400">{conGrupos ? "Fase de grupos: ve la tabla de cada grupo" : "Sin resultados"}</span>}
            </div>
            <div className="rounded-xl bg-azul-600/5 border border-azul-600/20 p-4 flex items-center gap-3">
              <Icono nombre="balon" className="text-3xl text-ink-700" />
              {goleador ? (
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-azul-700">Campeón goleador</span>
                  <span className="block font-bold text-ink-900 truncate">{goleador.nombre}</span>
                  <span className="block text-xs text-ink-500 truncate">{goleador.goles} goles · {goleador.equipo}</span>
                </span>
              ) : <span className="text-sm text-ink-400">Sin goles registrados</span>}
            </div>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 md:px-5 border-t border-ink-100 bg-ink-50/60" aria-label="Secciones del torneo">
          {tabs.map(([k, label]) => (
            <Link key={k} href={`/admin/historial/${id}?tab=${k}`} scroll={false}
              aria-current={tab === k ? "page" : undefined}
              className={`shrink-0 px-4 py-3 text-sm font-semibold border-b-2 -mb-px transition ${tab === k ? "border-azul-600 text-azul-700" : "border-transparent text-ink-500 hover:text-ink-900"}`}>
              {label}
            </Link>
          ))}
        </nav>
      </section>

      {tab === "tabla" && <TablaFinal tabla={tabla} miEquipo={miEquipo} />}
      {tab === "eliminatoria" && <CuadroEliminatoria llaves={llaves} />}
      {tab === "goleo" && <Goleo id={id} goleo={goleo} />}
      {tab === "resultados" && <Resultados id={id} />}
      {tab === "equipos" && <Equipos id={id} tabla={tabla} miEquipo={miEquipo} />}
    </div>
  );
}

type Tabla = Awaited<ReturnType<typeof computeStandings>>;

function TablaFinal({ tabla, miEquipo }: { tabla: Tabla; miEquipo: string | null }) {
  return (
    <section className="bg-white rounded-xl border border-ink-200 shadow-sm overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-ink-100 text-left text-xs uppercase tracking-wider text-ink-500">
            <th className="px-4 py-3 font-semibold w-10">#</th>
            <th className="px-4 py-3 font-semibold">Equipo</th>
            {["JJ", "G", "E", "P", "GF", "GC", "Dif"].map((h) => <th key={h} className="px-2 py-3 font-semibold text-center">{h}</th>)}
            <th className="px-4 py-3 font-semibold text-center">Pts</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {tabla.map((r, i) => {
            const primero = !r.grupo && r.posicion === 1 && !r.retirado;
            return (
            <Fragment key={r.equipoId}>
            {r.grupo && r.grupo !== tabla[i - 1]?.grupo && (
              <tr className="bg-ink-50">
                <td colSpan={10} className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-azul-700">Grupo {r.grupo}</td>
              </tr>
            )}
            <tr className={r.equipoId === miEquipo ? "bg-azul-600/5" : primero ? "bg-lima-500/10" : undefined}>
              <td className="px-4 py-2.5 font-bold text-ink-500">{primero ? <Icono nombre="trofeo" titulo="Campeón" className="text-lg text-amber-500" /> : r.posicion}</td>
              <td className="px-4 py-2.5">
                <span className="flex items-center gap-2">
                  <TeamBadge nombre={r.nombre} color={r.color} logoUrl={r.logoUrl} size={24} />
                  <span className={`font-semibold ${r.retirado ? "text-ink-400" : "text-ink-900"}`}>{r.nombre}</span>
                </span>
              </td>
              {[r.pj, r.pg, r.pe, r.pp, r.gf, r.gc, r.dif > 0 ? `+${r.dif}` : r.dif].map((v, k) => (
                <td key={k} className="px-2 py-2.5 text-center">{v}</td>
              ))}
              <td className="px-4 py-2.5 text-center font-bold text-azul-600">{r.pts}</td>
            </tr>
            </Fragment>
            );
          })}
          {tabla.length === 0 && <tr><td colSpan={10} className="px-4 py-12 text-center text-ink-400">Sin resultados</td></tr>}
        </tbody>
      </table>
    </section>
  );
}

async function Goleo({ id, goleo }: { id: string; goleo: Awaited<ReturnType<typeof computeGoleadores>> }) {
  const tarjetas = await computeTarjetas(id, 200);
  return (
    <div className="grid lg:grid-cols-2 gap-6 items-start">
      <section className="bg-white rounded-xl border border-ink-200 shadow-sm">
        <h3 className="px-5 py-4 border-b border-ink-100 font-bold">Goleo</h3>
        <ol className="divide-y divide-ink-100">
          {goleo.map((g, i) => (
            <li key={g.jugadorId} className="flex items-center gap-3 px-5 py-2.5">
              <span className={`w-6 text-center font-bold ${i === 0 ? "text-lima-800" : "text-ink-400"}`}>{i + 1}</span>
              <TeamBadge nombre={g.equipo} color={g.equipoColor} logoUrl={g.equipoLogoUrl} size={24} />
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-ink-900 truncate">{g.nombre}</span>
                <span className="block text-xs text-ink-500 truncate">{g.equipo}</span>
              </span>
              <span className="font-bold text-azul-600">{g.goles}</span>
            </li>
          ))}
          {goleo.length === 0 && <li className="px-5 py-10 text-center text-sm text-ink-400">Sin goles registrados</li>}
        </ol>
      </section>
      <section className="bg-white rounded-xl border border-ink-200 shadow-sm">
        <h3 className="px-5 py-4 border-b border-ink-100 font-bold">Tarjetas</h3>
        <ol className="divide-y divide-ink-100">
          {tarjetas.map((c) => (
            <li key={c.jugadorId} className="flex items-center gap-3 px-5 py-2.5">
              <TeamBadge nombre={c.equipo} color={c.equipoColor} logoUrl={c.equipoLogoUrl} size={24} />
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-ink-900 truncate">{c.nombre}</span>
                <span className="block text-xs text-ink-500 truncate">{c.equipo}</span>
              </span>
              {c.amarillas > 0 && (
                <span className="inline-flex items-center gap-1 text-sm font-semibold text-amber-600">
                  <span className="inline-block w-3 h-4 rounded-[2px] bg-amber-400" /> {c.amarillas}
                </span>
              )}
              {c.rojas > 0 && (
                <span className="inline-flex items-center gap-1 text-sm font-semibold text-red-600">
                  <span className="inline-block w-3 h-4 rounded-[2px] bg-red-500" /> {c.rojas}
                </span>
              )}
            </li>
          ))}
          {tarjetas.length === 0 && <li className="px-5 py-10 text-center text-sm text-ink-400">Sin tarjetas registradas</li>}
        </ol>
      </section>
    </div>
  );
}

async function Resultados({ id }: { id: string }) {
  const { partidos, jugadores } = await cargarFichas([id]);
  return <FichaClient partidos={partidos} jugadores={jugadores} soloLectura />;
}

async function Equipos({ id, tabla, miEquipo }: { id: string; tabla: Tabla; miEquipo: string | null }) {
  // Plantilla guardada de cada equipo al finalizar el torneo, más quien
  // registró goles o tarjetas (por si algo quedó fuera)
  const [plantilla, goles, tarjetas, marcadores] = await Promise.all([
    db.select({ jugadorId: t.torneoJugadores.jugadorId, equipoId: t.torneoJugadores.equipoId, nombre: t.jugadores.nombre, apellido: t.jugadores.apellidoPaterno, numero: t.jugadores.numero })
      .from(t.torneoJugadores)
      .innerJoin(t.jugadores, eq(t.torneoJugadores.jugadorId, t.jugadores.id))
      .where(eq(t.torneoJugadores.torneoId, id)),
    db.select({ jugadorId: t.goles.jugadorId, equipoId: t.goles.equipoId, nombre: t.jugadores.nombre, apellido: t.jugadores.apellidoPaterno, numero: t.jugadores.numero, n: count() })
      .from(t.goles)
      .innerJoin(t.partidos, eq(t.goles.partidoId, t.partidos.id))
      .innerJoin(t.jugadores, eq(t.goles.jugadorId, t.jugadores.id))
      .where(eq(t.partidos.torneoId, id))
      .groupBy(t.goles.jugadorId, t.goles.equipoId, t.jugadores.nombre, t.jugadores.apellidoPaterno, t.jugadores.numero),
    db.select({ jugadorId: t.tarjetas.jugadorId, equipoId: t.tarjetas.equipoId, nombre: t.jugadores.nombre, apellido: t.jugadores.apellidoPaterno, numero: t.jugadores.numero, tipo: t.tarjetas.tipo, n: count() })
      .from(t.tarjetas)
      .innerJoin(t.partidos, eq(t.tarjetas.partidoId, t.partidos.id))
      .innerJoin(t.jugadores, eq(t.tarjetas.jugadorId, t.jugadores.id))
      .where(eq(t.partidos.torneoId, id))
      .groupBy(t.tarjetas.jugadorId, t.tarjetas.equipoId, t.jugadores.nombre, t.jugadores.apellidoPaterno, t.jugadores.numero, t.tarjetas.tipo),
    db.select({ local: t.partidos.equipoLocalId, visitante: t.partidos.equipoVisitanteId, gl: t.partidos.golesLocal, gv: t.partidos.golesVisitante })
      .from(t.partidos).where(and(eq(t.partidos.torneoId, id), eq(t.partidos.estado, "finalizado"))),
  ]);
  // Goles de cada equipo en todo el torneo (la tabla no suma la eliminatoria)
  const golesDe = new Map<string, number>();
  for (const m of marcadores) {
    golesDe.set(m.local, (golesDe.get(m.local) ?? 0) + (m.gl ?? 0));
    golesDe.set(m.visitante, (golesDe.get(m.visitante) ?? 0) + (m.gv ?? 0));
  }
  type Fila = { nombre: string; numero: number | null; goles: number; amarillas: number; rojas: number };
  const porEquipo = new Map<string, Map<string, Fila>>();
  const fila = (equipoId: string, j: { jugadorId: string; nombre: string; apellido: string; numero: number | null }) => {
    const m = porEquipo.get(equipoId) ?? new Map<string, Fila>();
    porEquipo.set(equipoId, m);
    let f = m.get(j.jugadorId);
    if (!f) m.set(j.jugadorId, (f = { nombre: `${j.nombre} ${j.apellido}`.trim(), numero: j.numero, goles: 0, amarillas: 0, rojas: 0 }));
    return f;
  };
  for (const j of plantilla) fila(j.equipoId, j);
  for (const g of goles) fila(g.equipoId, g).goles += g.n;
  for (const c of tarjetas) fila(c.equipoId, c)[c.tipo === "roja" ? "rojas" : "amarillas"] += c.n;

  return (
    <div>
      <p className="text-xs text-ink-500 mb-4">
        Plantilla de cada equipo en este torneo, con sus goles y tarjetas. En torneos cerrados antes de que
        el sistema guardara plantillas, solo aparecen quienes anotaron o recibieron tarjeta.
      </p>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {tabla.map((r, i) => {
          const jugadores = [...(porEquipo.get(r.equipoId)?.values() ?? [])]
            .sort((a, b) => b.goles - a.goles || (a.numero ?? 999) - (b.numero ?? 999) || a.nombre.localeCompare(b.nombre, "es"));
          const golesSinJugador = Math.max(0, (golesDe.get(r.equipoId) ?? 0) - jugadores.reduce((acc, j) => acc + j.goles, 0));
          return (
            <section key={r.equipoId}
              className={`bg-white rounded-xl border shadow-sm ${r.equipoId === miEquipo ? "border-azul-600" : "border-ink-200"}`}>
              <header className="px-4 py-3 border-b border-ink-100 flex items-center gap-3">
                <span className="w-7 text-center font-bold text-ink-400">{!r.grupo && i === 0 && !r.retirado ? <Icono nombre="trofeo" titulo="Campeón" className="text-lg text-amber-500" /> : `${r.posicion}°${r.grupo ?? ""}`}</span>
                <TeamBadge nombre={r.nombre} color={r.color} logoUrl={r.logoUrl} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-ink-900 truncate">{r.nombre}</span>
                  <span className="block text-xs text-ink-500">{r.pts} pts · {r.pg}G {r.pe}E {r.pp}P · {r.gf}:{r.gc} · {jugadores.length} jugadores</span>
                </span>
              </header>
              {jugadores.length === 0 ? (
                <p className="px-4 py-4 text-sm text-ink-400">Sin jugadores registrados</p>
              ) : (
                <ul className="divide-y divide-ink-100 text-sm">
                  {jugadores.map((j) => (
                    <li key={j.nombre + j.numero} className="flex items-center gap-2 px-4 py-2">
                      <span className="w-7 text-xs font-bold text-ink-400 text-center">{j.numero ?? "—"}</span>
                      <span className="flex-1 truncate">{j.nombre}</span>
                      {j.goles > 0 && <span className="font-semibold text-ink-900 inline-flex items-center gap-1">{j.goles} <Icono nombre="balon" /></span>}
                      {j.amarillas > 0 && <span className="inline-flex items-center gap-1 text-xs"><span className="w-2 h-2.5 rounded-[2px] bg-amber-400" />{j.amarillas}</span>}
                      {j.rojas > 0 && <span className="inline-flex items-center gap-1 text-xs"><span className="w-2 h-2.5 rounded-[2px] bg-red-600" />{j.rojas}</span>}
                    </li>
                  ))}
                </ul>
              )}
              {golesSinJugador > 0 && (
                <p className="px-4 py-2 border-t border-ink-100 text-xs text-ink-500">+{golesSinJugador} por default sin jugador</p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
