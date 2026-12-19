import { Icono } from "@/components/Icono";
import type { Metadata } from "next";
import Link from "next/link";
import { and, count, desc, asc, eq, gte, lte, lt, inArray, or, ne, isNotNull, sql } from "drizzle-orm";
import { db, tables as t } from "@/db";
import { requireUser, requireLigaId } from "@/lib/auth";
import { contarNoLeidas, listarNoLeidas } from "@/lib/notificaciones";
import { fmtFechaCorta, fmtFechaHora, hoyMexico, plural } from "@/lib/format";
import { ESTADO_PARTIDO, estadoInfo } from "@/lib/labels";
import { Icon, type IconName } from "@/components/admin/icons";
import { PageHeader, Badge, TeamBadge, EmptyState } from "@/components/admin/ui";
import FinalizarTorneo from "@/components/admin/FinalizarTorneo";
import { etiquetaDeJornada, etiquetaJornada, ladoGanador, marcadorPenales } from "@/lib/eliminatoria";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await requireUser();
  const ligaId = await requireLigaId(user);

  const torneoIds = (
    await db.select({ id: t.torneos.id }).from(t.torneos).where(eq(t.torneos.ligaId, ligaId))
  ).map((r) => r.id);

  const partidoFilter = torneoIds.length
    ? inArray(t.partidos.torneoId, torneoIds)
    : eq(t.partidos.torneoId, "00000000-0000-0000-0000-000000000000");

  const [equiposCount, jugadoresCount, torneosActivos, jugados, siguientePartido, ultimoPartido] =
    await Promise.all([
      db.select({ n: count() }).from(t.equipos).where(eq(t.equipos.ligaId, ligaId)),
      db.select({ n: count() }).from(t.jugadores)
        .innerJoin(t.equipos, eq(t.jugadores.equipoId, t.equipos.id))
        .where(eq(t.equipos.ligaId, ligaId)),
      db.select({ n: count() }).from(t.torneos)
        .where(and(eq(t.torneos.ligaId, ligaId), eq(t.torneos.estado, "en_curso"))),
      db.select({ n: count() }).from(t.partidos)
        .where(and(partidoFilter, eq(t.partidos.estado, "finalizado"))),
      // Ancla de la SIGUIENTE jornada: el partido programado más próximo
      db.query.partidos.findFirst({
        where: (p, { and, eq }) =>
          and(partidoFilter, eq(p.estado, "programado"), gte(t.partidos.fecha, hoyMexico())),
        orderBy: [asc(t.partidos.fecha), asc(t.partidos.hora)],
        columns: { torneoId: true, jornada: true },
      }),
      // Ancla de la ÚLTIMA jornada jugada: el resultado más reciente
      db.query.partidos.findFirst({
        where: (p, { and, eq }) => and(partidoFilter, eq(p.estado, "finalizado")),
        orderBy: [desc(t.partidos.fecha), desc(t.partidos.hora)],
        columns: { torneoId: true, jornada: true },
      }),
    ]);

  // Jornada completa de cada ancla (todos los partidos, no solo 5)
  const [proximos, recientes] = await Promise.all([
    siguientePartido
      ? db.query.partidos.findMany({
          where: (p, { and, eq }) => and(
            eq(p.torneoId, siguientePartido.torneoId),
            eq(p.jornada, siguientePartido.jornada),
            eq(p.estado, "programado"),
          ),
          orderBy: [asc(t.partidos.fecha), asc(t.partidos.hora)],
          with: { equipoLocal: true, equipoVisitante: true, torneo: { columns: { nombre: true } } },
        })
      : Promise.resolve([]),
    ultimoPartido
      ? db.query.partidos.findMany({
          where: (p, { and, eq }) => and(
            eq(p.torneoId, ultimoPartido.torneoId),
            eq(p.jornada, ultimoPartido.jornada),
            eq(p.estado, "finalizado"),
          ),
          orderBy: [asc(t.partidos.fecha), asc(t.partidos.hora)],
          with: { equipoLocal: true, equipoVisitante: true, torneo: { columns: { nombre: true } } },
        })
      : Promise.resolve([]),
  ]);

  // El capitán ve las cifras de SU equipo, no las de toda la liga
  const capitan = user.rol === "admin_equipo" && user.equipoId ? user.equipoId : null;
  const delEquipo = capitan
    ? or(eq(t.partidos.equipoLocalId, capitan), eq(t.partidos.equipoVisitanteId, capitan))
    : undefined;
  // El árbitro, las de SUS partidos en torneos en curso
  const arbitro = user.rol === "arbitro" && user.arbitroId ? user.arbitroId : null;
  const cuentaArbitro = arbitro
    ? (await db.select({
        porCapturar: sql<number>`count(*) filter (where ${t.partidos.fichaCompletada} = false and ${t.partidos.fecha} <= ${hoyMexico()})`.mapWith(Number),
        porPitar: sql<number>`count(*) filter (where ${t.partidos.fichaCompletada} = false and ${t.partidos.fecha} > ${hoyMexico()})`.mapWith(Number),
        capturadas: sql<number>`count(*) filter (where ${t.partidos.fichaCompletada})`.mapWith(Number),
        torneos: sql<number>`count(distinct ${t.partidos.torneoId})`.mapWith(Number),
      }).from(t.partidos)
        .innerJoin(t.torneos, eq(t.partidos.torneoId, t.torneos.id))
        .where(and(eq(t.torneos.ligaId, ligaId), eq(t.torneos.estado, "en_curso"),
          eq(t.partidos.arbitroId, arbitro), ne(t.partidos.estado, "cancelado"))))[0]
    : null;
  const propio = Boolean(capitan || arbitro);
  const statsEquipo = capitan
    ? await Promise.all([
        db.select({ n: count() }).from(t.jugadores)
          .where(and(eq(t.jugadores.equipoId, capitan), eq(t.jugadores.activo, true), eq(t.jugadores.aprobado, true))),
        db.select({ n: count() }).from(t.torneoEquipos)
          .innerJoin(t.torneos, eq(t.torneoEquipos.torneoId, t.torneos.id))
          .where(and(eq(t.torneoEquipos.equipoId, capitan), eq(t.torneos.estado, "en_curso"), eq(t.torneoEquipos.retirado, false))),
        db.select({ n: count() }).from(t.partidos)
          .where(and(partidoFilter, delEquipo, eq(t.partidos.estado, "finalizado"))),
        db.select({ n: count() }).from(t.partidos)
          .where(and(partidoFilter, delEquipo, eq(t.partidos.estado, "programado"), gte(t.partidos.fecha, hoyMexico()))),
      ])
    : null;

  const stats: { icon: IconName; value: number; label: string; accent: string }[] = statsEquipo ? [
    { icon: "jugadores", value: statsEquipo[0][0].n, label: "Jugadores activos", accent: "text-lima-800 bg-lima-500/15 border-l-lima-500" },
    { icon: "torneos", value: statsEquipo[1][0].n, label: "Torneos en curso", accent: "text-azul-400 bg-azul-400/10 border-l-azul-400" },
    { icon: "calendario", value: statsEquipo[2][0].n, label: "Partidos jugados", accent: "text-ink-700 bg-ink-700/10 border-l-ink-700" },
    { icon: "equipos", value: statsEquipo[3][0].n, label: "Partidos por jugar", accent: "text-azul-600 bg-azul-600/10 border-l-azul-600" },
  ] : cuentaArbitro ? [
    { icon: "ficha", value: cuentaArbitro.porCapturar, label: "Por capturar", accent: "text-amber-700 bg-amber-100 border-l-amber-400" },
    { icon: "calendario", value: cuentaArbitro.porPitar, label: "Por pitar", accent: "text-azul-600 bg-azul-600/10 border-l-azul-600" },
    { icon: "estadisticas", value: cuentaArbitro.capturadas, label: "Capturadas", accent: "text-lima-800 bg-lima-500/15 border-l-lima-500" },
    { icon: "torneos", value: cuentaArbitro.torneos, label: "Torneos", accent: "text-azul-400 bg-azul-400/10 border-l-azul-400" },
  ] : [
    { icon: "equipos", value: equiposCount[0].n, label: "Equipos", accent: "text-azul-600 bg-azul-600/10 border-l-azul-600" },
    { icon: "jugadores", value: jugadoresCount[0].n, label: "Jugadores", accent: "text-lima-800 bg-lima-500/15 border-l-lima-500" },
    { icon: "torneos", value: torneosActivos[0].n, label: "Torneos activos", accent: "text-azul-400 bg-azul-400/10 border-l-azul-400" },
    { icon: "calendario", value: jugados[0].n, label: "Partidos jugados", accent: "text-ink-700 bg-ink-700/10 border-l-ink-700" },
  ];

  const programado = estadoInfo(ESTADO_PARTIDO, "programado");
  const finalizado = estadoInfo(ESTADO_PARTIDO, "finalizado");

  // Partidos programados con un equipo dado de baja: pendientes de asignar
  const esAdminLiga = user.rol === "superadmin" || user.rol === "admin_liga";

  // Pendientes que requieren a la liga: se muestran en grande arriba del
  // dashboard (la campana sola se pasa por alto)
  const atencion = esAdminLiga
    ? await Promise.all([
        db.select({
          id: t.jugadores.id, nombre: t.jugadores.nombre, apellido: t.jugadores.apellidoPaterno,
          aprobado: t.jugadores.aprobado, foto: t.jugadores.fotoPendienteUrl, cambios: t.jugadores.cambiosPendientes,
          equipoId: t.equipos.id, equipo: t.equipos.nombre, color: t.equipos.colorLocal, logo: t.equipos.logoUrl,
        })
          .from(t.jugadores)
          .innerJoin(t.equipos, eq(t.jugadores.equipoId, t.equipos.id))
          .where(and(
            eq(t.equipos.ligaId, ligaId),
            or(eq(t.jugadores.aprobado, false), isNotNull(t.jugadores.fotoPendienteUrl), isNotNull(t.jugadores.cambiosPendientes)),
          ))
          .orderBy(desc(t.jugadores.updatedAt)),
        torneoIds.length
          ? db.select({ n: count() }).from(t.reclamos)
              .where(and(inArray(t.reclamos.torneoId, torneoIds), eq(t.reclamos.estado, "pendiente")))
          : Promise.resolve([{ n: 0 }]),
        // Solo de torneos en curso: lo finalizado ya es historial
        db.select({ n: count() }).from(t.partidos)
          .innerJoin(t.torneos, eq(t.partidos.torneoId, t.torneos.id))
          .where(and(
            eq(t.torneos.ligaId, ligaId), eq(t.torneos.estado, "en_curso"),
            eq(t.partidos.estado, "programado"), eq(t.partidos.fichaCompletada, false), lt(t.partidos.fecha, hoyMexico()),
          )),
        // Torneos en curso con todas sus fichas capturadas: listos para cerrarse
        db.select({
          id: t.torneos.id, nombre: t.torneos.nombre,
          total: count(t.partidos.id),
          // Con grupos y sin eliminatoria, quizá falta armarla
          eliminatoria: sql<boolean>`exists (select 1 from ${t.torneoEquipos} te where te.torneo_id = ${t.torneos.id} and te.grupo is not null)
            and not exists (select 1 from ${t.eliminatoriaLlaves} l where l.torneo_id = ${t.torneos.id})`,
          faltan: sql<number>`count(*) filter (where ${t.partidos.fichaCompletada} = false)`.mapWith(Number),
        })
          .from(t.torneos)
          .innerJoin(t.partidos, and(eq(t.partidos.torneoId, t.torneos.id), ne(t.partidos.estado, "cancelado")))
          .where(and(eq(t.torneos.ligaId, ligaId), eq(t.torneos.estado, "en_curso")))
          .groupBy(t.torneos.id, t.torneos.nombre),
      ])
    : null;
  let pendientesAsignar: { torneoId: string; nombre: string; n: number }[] = [];
  if (esAdminLiga && torneoIds.length) {
    const bajas = await db.select({
      torneoId: t.torneoEquipos.torneoId,
      equipoId: t.torneoEquipos.equipoId,
      jornadaRetiro: t.torneoEquipos.jornadaRetiro,
    }).from(t.torneoEquipos)
      .where(and(inArray(t.torneoEquipos.torneoId, torneoIds), eq(t.torneoEquipos.retirado, true)));
    if (bajas.length) {
      const torneosConBaja = [...new Set(bajas.map((b) => b.torneoId))];
      const progs = await db.query.partidos.findMany({
        where: (p, { and: andOp, eq: eqOp }) => andOp(
          inArray(t.partidos.torneoId, torneosConBaja), eqOp(p.estado, "programado")),
        columns: { torneoId: true, jornada: true, equipoLocalId: true, equipoVisitanteId: true },
        with: { torneo: { columns: { nombre: true } } },
      });
      const retiro = new Map(bajas.map((b) => [`${b.torneoId}|${b.equipoId}`, b.jornadaRetiro ?? 0]));
      const porTorneo = new Map<string, { nombre: string; n: number }>();
      for (const p of progs) {
        const rl = retiro.get(`${p.torneoId}|${p.equipoLocalId}`);
        const rv = retiro.get(`${p.torneoId}|${p.equipoVisitanteId}`);
        if ((rl != null && p.jornada >= rl) || (rv != null && p.jornada >= rv)) {
          const acc = porTorneo.get(p.torneoId) ?? { nombre: p.torneo.nombre, n: 0 };
          acc.n++;
          porTorneo.set(p.torneoId, acc);
        }
      }
      pendientesAsignar = [...porTorneo.entries()].map(([torneoId, v]) => ({ torneoId, ...v }));
    }
  }

  // Lo propio de cada rol, antes que el resumen general de la liga
  const hoy = hoyMexico();
  const misPartidos = user.rol === "admin_equipo" && user.equipoId
    ? await db.query.partidos.findMany({
        where: (p, { and: andOp }) => andOp(
          partidoFilter,
          or(eq(t.partidos.equipoLocalId, user.equipoId!), eq(t.partidos.equipoVisitanteId, user.equipoId!)),
          eq(t.partidos.estado, "programado"),
          gte(t.partidos.fecha, hoy),
        ),
        orderBy: [asc(t.partidos.fecha), asc(t.partidos.hora)],
        limit: 4,
        with: { equipoLocal: true, equipoVisitante: true, torneo: { columns: { nombre: true } }, cancha: { columns: { nombre: true } } },
      })
    : [];
  const misFichas = user.rol === "arbitro" && user.arbitroId
    ? await db.query.partidos.findMany({
        where: (p, { and: andOp }) => andOp(
          partidoFilter,
          eq(t.partidos.arbitroId, user.arbitroId!),
          ne(t.partidos.estado, "finalizado"),
          ne(t.partidos.estado, "cancelado"),
          lte(t.partidos.fecha, hoy),
        ),
        orderBy: [asc(t.partidos.fecha), asc(t.partidos.hora)],
        limit: 5,
        with: { equipoLocal: true, equipoVisitante: true, torneo: { columns: { nombre: true } } },
      })
    : [];

  const misProximos = arbitro
    ? await db.query.partidos.findMany({
        where: (p, { and: andOp }) => andOp(
          partidoFilter, eq(t.partidos.arbitroId, arbitro), eq(t.partidos.estado, "programado"), sql`${t.partidos.fecha} > ${hoy}`,
        ),
        orderBy: [asc(t.partidos.fecha), asc(t.partidos.hora)],
        limit: 4,
        with: { equipoLocal: true, equipoVisitante: true, torneo: { columns: { nombre: true } }, cancha: { columns: { nombre: true } } },
      })
    : [];
  // Capitán y árbitro: sus resultados, no los de toda la liga
  const resultados = propio
    ? await db.query.partidos.findMany({
        where: (p, { and: andOp }) => andOp(
          partidoFilter, eq(t.partidos.estado, "finalizado"),
          capitan ? delEquipo : eq(t.partidos.arbitroId, arbitro!),
        ),
        orderBy: [desc(t.partidos.fecha), desc(t.partidos.hora)],
        limit: 4,
        with: { equipoLocal: true, equipoVisitante: true, torneo: { columns: { nombre: true } } },
      })
    : recientes;

  const [avisos, sinLeer] = capitan
    ? await Promise.all([listarNoLeidas(user, ligaId, 5), contarNoLeidas(user, ligaId)])
    : [[], 0];

  return (
    <div>
      <PageHeader title={propio ? `Hola, ${user.nombre.split(" ")[0]}` : "Dashboard"}
        subtitle={capitan ? "Resumen de tu equipo" : arbitro ? "Tus partidos y fichas" : "Resumen de la liga activa"} />

      {atencion && (
        <PorAtender
          jugadores={atencion[0]} reclamos={atencion[1][0].n} sinFicha={atencion[2][0].n}
          listos={atencion[3].filter((x) => x.total > 0 && x.faltan === 0)}
        />
      )}

      {pendientesAsignar.length > 0 && (
        <section className="mb-8 space-y-2">
          {pendientesAsignar.map((b) => (
            <Link
              key={b.torneoId}
              href={`/admin/torneos/${b.torneoId}/ajuste`}
              className="flex items-center gap-3 bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 hover:bg-amber-100 transition"
            >
              <Icon name="calendario" className="w-5 h-5 text-amber-700 shrink-0" />
              <span className="text-sm font-semibold text-amber-800 flex-1">
                Tienes {plural(b.n, "partido pendiente", "partidos pendientes")} de asignar
                en <strong>{b.nombre}</strong> (equipo dado de baja)
              </span>
              <span className="text-xs font-bold text-amber-700 whitespace-nowrap">Ir a asignar <Icono nombre="flecha-der" /></span>
            </Link>
          ))}
        </section>
      )}

      {capitan && <MisAvisos avisos={avisos} total={sinLeer} />}

      {user.rol === "admin_equipo" && user.equipoId && (
        <section className="bg-white rounded-xl border border-ink-200 border-l-4 border-l-azul-600 shadow-sm mb-8">
          <h3 className="px-5 py-4 border-b border-ink-100 font-bold flex items-center justify-between gap-3">
            <span>Próximos partidos de mi equipo</span>
            <Link href="/admin/calendario" className="text-xs font-bold text-azul-600 hover:text-azul-800 whitespace-nowrap">Ver todos <Icono nombre="flecha-der" /></Link>
          </h3>
          {misPartidos.length === 0 ? (
            <p className="px-5 py-6 text-sm text-ink-400">Tu equipo no tiene partidos programados por venir.</p>
          ) : (
            <MisPartidos partidos={misPartidos} hoy={hoy} cedula />
          )}
        </section>
      )}

      {user.rol === "arbitro" && user.arbitroId && (
        <section className="bg-white rounded-xl border border-ink-200 border-l-4 border-l-amber-400 shadow-sm mb-8">
          <h3 className="px-5 py-4 border-b border-ink-100 font-bold flex items-center justify-between">
            <span>Mis fichas por capturar</span>
            <Link href="/admin/ficha" className="text-xs font-bold text-azul-600 hover:text-azul-800">
              Ir a Ficha Arbitral <Icono nombre="flecha-der" />
            </Link>
          </h3>
          {misFichas.length === 0 ? (
            <p className="px-5 py-6 text-sm text-ink-400">No tienes fichas pendientes de captura.</p>
          ) : (
            <ul className="p-4 space-y-2">
              {misFichas.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 bg-ink-50 rounded-lg pl-4 pr-2.5 py-2.5 border border-ink-100 text-sm">
                  <span className="min-w-0">
                    <span className="block text-ink-900 font-semibold">{p.equipoLocal.nombre} vs {p.equipoVisitante.nombre}</span>
                    <span className="block text-xs text-ink-500 mt-0.5">
                      {etiquetaJornada(p)} · {fmtFechaCorta(p.fecha)} {p.hora} · {p.torneo.nombre}
                    </span>
                  </span>
                  <Link href={`/admin/ficha?partido=${p.id}`}
                    className="shrink-0 rounded-lg bg-azul-600 hover:bg-azul-700 px-4 py-2.5 text-sm font-bold text-white">
                    Capturar
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {arbitro && misProximos.length > 0 && (
        <section className="bg-white rounded-xl border border-ink-200 border-l-4 border-l-azul-600 shadow-sm mb-8">
          <h3 className="px-5 py-4 border-b border-ink-100 font-bold flex items-center justify-between gap-3">
            <span>Mis próximos partidos</span>
            <Link href="/admin/calendario" className="text-xs font-bold text-azul-600 hover:text-azul-800 whitespace-nowrap">Ver todos <Icono nombre="flecha-der" /></Link>
          </h3>
          <MisPartidos partidos={misProximos} hoy={hoy} cedula />
        </section>
      )}

      {/* Capitán y árbitro en celular: las 4 cifras en un solo renglón */}
      <div className={`grid lg:grid-cols-4 mb-8 ${propio ? "grid-cols-4 gap-2 sm:gap-4" : "grid-cols-2 gap-4"}`}>
        {stats.map((s) => {
          const [text, bg, border] = s.accent.split(" ");
          return (
            <div key={s.label} className={`bg-white rounded-xl ${propio ? "p-3 max-sm:text-center sm:p-5" : "p-5"} border border-ink-200 border-l-4 shadow-sm ${border}`}>
              <div className={`w-10 h-10 rounded-lg ${text} ${bg} ${propio ? "hidden sm:flex" : "flex"} items-center justify-center mb-3`}>
                <Icon name={s.icon} className="w-5 h-5" />
              </div>
              <div className="text-2xl font-bold">{s.value}</div>
              <div className={`text-ink-500 ${propio ? "text-[11px] leading-tight sm:text-sm" : "text-sm"}`}>{s.label}</div>
            </div>
          );
        })}
      </div>

      <div className={propio ? "" : "grid lg:grid-cols-2 gap-6"}>
        {!propio && <section className="bg-white rounded-xl border border-ink-200 shadow-sm">
          <h3 className="px-5 py-4 border-b border-ink-100 font-bold">
            Próximos partidos
            {proximos.length > 0 && (
              <span className="ml-2 text-xs font-semibold text-ink-500">
                {etiquetaDeJornada(proximos, proximos[0].jornada)} · {proximos[0].torneo.nombre}
              </span>
            )}
          </h3>
          {proximos.length === 0 ? (
            <EmptyState icon="calendario" text="Sin partidos próximos" />
          ) : (
            <ul className="p-4 space-y-3">
              {proximos.map((p) => (
                <li key={p.id} className="bg-ink-50 rounded-lg p-4 border border-ink-100">
                  <div className="flex items-center justify-between text-xs text-ink-500 mb-2">
                    <span>{etiquetaJornada(p)} · {fmtFechaCorta(p.fecha)} · {p.hora}</span>
                    <Badge tone={programado.tone}>{programado.label}</Badge>
                  </div>
                  <div className="grid grid-cols-[1fr_64px_1fr] items-center gap-2">
                    <span className="flex items-center gap-2 min-w-0">
                      <TeamBadge nombre={p.equipoLocal.nombre} color={p.equipoLocal.colorLocal} />
                      <span className="text-sm font-medium leading-tight line-clamp-2 break-words">{p.equipoLocal.nombre}</span>
                    </span>
                    <span className="text-ink-500 text-sm font-semibold text-center">vs</span>
                    <span className="flex items-center gap-2 min-w-0 justify-end">
                      <span className="text-sm font-medium leading-tight line-clamp-2 break-words text-right">{p.equipoVisitante.nombre}</span>
                      <TeamBadge nombre={p.equipoVisitante.nombre} color={p.equipoVisitante.colorLocal} />
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>}

        <section className="bg-white rounded-xl border border-ink-200 shadow-sm">
          <h3 className="px-5 py-4 border-b border-ink-100 font-bold">
            {capitan ? "Últimos resultados de mi equipo" : arbitro ? "Mis últimos partidos" : "Últimos resultados"}
            {!propio && recientes.length > 0 && (
              <span className="ml-2 text-xs font-semibold text-ink-500">
                {etiquetaDeJornada(recientes, recientes[0].jornada)} · {recientes[0].torneo.nombre}
              </span>
            )}
          </h3>
          {resultados.length === 0 ? (
            <EmptyState icon="estadisticas" text="Sin resultados aún" />
          ) : (
            <ul className="p-4 space-y-3">
              {resultados.map((p) => {
                const lWin = ladoGanador(p) === "local";
                const vWin = ladoGanador(p) === "visitante";
                return (
                  <li key={p.id} className="bg-ink-50 rounded-lg p-3 border border-ink-100">
                    <div className="flex items-center justify-between text-xs text-ink-500 mb-2">
                      <span>{etiquetaJornada(p)} · {fmtFechaCorta(p.fecha)}{propio ? ` · ${p.torneo.nombre}` : ""}</span>
                      <Badge tone={finalizado.tone}>{finalizado.label}</Badge>
                    </div>
                    <div className="grid grid-cols-[1fr_64px_1fr] items-center gap-2">
                      <span className={`flex items-center gap-2 min-w-0 ${lWin ? "text-ink-900 font-semibold" : "text-ink-500"}`}>
                        <TeamBadge nombre={p.equipoLocal.nombre} color={p.equipoLocal.colorLocal} size={24} />
                        <span className="text-sm leading-tight line-clamp-2 break-words">{p.equipoLocal.nombre}</span>
                      </span>
                      <span className="font-bold whitespace-nowrap text-center">
                        {p.golesLocal} - {p.golesVisitante}
                        {marcadorPenales(p) && <span className="block text-[11px] font-semibold text-ink-500">Pen. {marcadorPenales(p)}</span>}
                      </span>
                      <span className={`flex items-center gap-2 min-w-0 justify-end ${vWin ? "text-ink-900 font-semibold" : "text-ink-500"}`}>
                        <span className="text-sm leading-tight line-clamp-2 break-words text-right">{p.equipoVisitante.nombre}</span>
                        <TeamBadge nombre={p.equipoVisitante.nombre} color={p.equipoVisitante.colorLocal} size={24} />
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

type Aviso = { id: string; titulo: string; detalle: string; createdAt: Date };

/** Avisos sin leer del capitán: movimientos del draft, altas, reclamos… */
function MisAvisos({ avisos, total }: { avisos: Aviso[]; total: number }) {
  return (
    <section className="bg-white rounded-xl border border-ink-200 border-l-4 border-l-lima-500 shadow-sm mb-8">
      <h3 className="px-5 py-4 border-b border-ink-100 font-bold flex items-center justify-between gap-3">
        <span className="flex items-center gap-2">
          Notificaciones
          {total > 0 && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{total}</span>}
        </span>
        <Link href="/admin/notificaciones" className="text-xs font-bold text-azul-600 hover:text-azul-800 whitespace-nowrap">Ver todas <Icono nombre="flecha-der" /></Link>
      </h3>
      {avisos.length === 0 ? (
        <p className="px-5 py-6 text-sm text-ink-500">No tienes avisos sin leer.</p>
      ) : (
        <ul className="divide-y divide-ink-100">
          {avisos.map((a) => (
            <li key={a.id}>
              {/* Sin precarga: abrirlo lo marca como leído */}
              <Link href={`/admin/notificaciones/ir/${a.id}`} prefetch={false} className="flex items-center gap-3 px-5 py-3 hover:bg-ink-50">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink-900">{a.titulo}</span>
                  {a.detalle && <span className="block text-sm text-ink-600 line-clamp-2 break-words">{a.detalle}</span>}
                  <span className="block text-xs text-ink-500 mt-0.5">{fmtFechaHora(a.createdAt)}</span>
                </span>
                <Icono nombre="flecha-der" className="text-ink-400 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type PendienteJugador = {
  id: string; nombre: string; apellido: string; aprobado: boolean; foto: string | null;
  cambios: unknown; equipoId: string; equipo: string; color: string; logo: string | null;
};

/** Panel "Notificaciones" del admin de liga: aprobaciones, reclamos y fichas. */
function PorAtender({ jugadores, reclamos, sinFicha, listos }: {
  jugadores: PendienteJugador[]; reclamos: number; sinFicha: number; listos: { id: string; nombre: string; eliminatoria: boolean }[];
}) {
  const total = jugadores.length + reclamos + sinFicha + listos.length;
  if (total === 0) {
    return (
      <div className="mb-8 flex items-center gap-3 bg-lima-500/10 border border-lima-500/40 rounded-xl px-4 py-3 text-sm text-lima-900">
        <Icono nombre="check" className="text-lg text-lima-700" /> Todo al día: no hay jugadores por aprobar, reclamos ni fichas pendientes.
      </div>
    );
  }
  const tipo = (j: PendienteJugador) =>
    !j.aprobado ? "Alta nueva" : j.foto && j.cambios ? "Foto y cambios" : j.foto ? "Foto nueva" : "Cambio de datos";
  const visibles = jugadores.slice(0, 6);
  return (
    <section className="mb-8 rounded-2xl border-2 border-amber-400 bg-amber-50 shadow-sm overflow-hidden">
      <div className="px-5 py-4 flex flex-wrap items-center gap-3 border-b border-amber-200 bg-amber-100/70">
        <span className="relative flex w-3 h-3">
          <span className="absolute inline-flex h-full w-full rounded-full bg-amber-500 opacity-75 animate-ping" />
          <span className="relative inline-flex w-3 h-3 rounded-full bg-amber-500" />
        </span>
        <h2 className="font-bold text-amber-900 text-lg flex-1">Notificaciones</h2>
        <span className="bg-amber-500 text-white text-sm font-bold rounded-full px-3 py-0.5">{total}</span>
      </div>

      <div className="grid sm:grid-cols-3 gap-3 p-4">
        <Contador n={jugadores.length} titulo="Jugadores por aprobar" detalle="Altas, fotos y cambios de capitanes" href="/admin/jugadores?pendientes=1" icon="jugadores" />
        <Contador n={reclamos} titulo="Reclamos sin atender" detalle="Levantados por los equipos" href="/admin/reclamos" icon="reclamos" />
        <Contador n={sinFicha} titulo="Fichas sin capturar" detalle="Partidos ya jugados sin resultado" href="/admin/ficha" icon="ficha" />
      </div>

      {listos.length > 0 && (
        <div className="px-4 pb-4">
          <ul className="bg-white rounded-xl border border-amber-200 divide-y divide-amber-100">
            {listos.map((tr) => (
              <li key={tr.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                <Icon name="torneos" className="w-5 h-5 text-amber-600 shrink-0" />
                <span className="flex-1 min-w-0">
                  <strong className="text-ink-900">{tr.nombre}</strong>
                  <span className="text-ink-600">{tr.eliminatoria
                    ? " terminó su fase de grupos. ¿Sigue la eliminatoria o ya se finaliza?"
                    : " tiene todas sus fichas capturadas. ¿Marcarlo como finalizado?"}</span>
                </span>
                {tr.eliminatoria && (
                  <Link href={`/admin/torneos/${tr.id}/eliminatoria`} className="text-xs font-bold text-white bg-azul-600 hover:bg-azul-800 rounded-lg px-3 py-1.5 whitespace-nowrap">
                    Armar eliminatoria
                  </Link>
                )}
                <FinalizarTorneo id={tr.id} nombre={tr.nombre} compacto={tr.eliminatoria} sinEliminatoria={tr.eliminatoria} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {visibles.length > 0 && (
        <div className="px-4 pb-4">
          <ul className="bg-white rounded-xl border border-amber-200 divide-y divide-amber-100">
            {visibles.map((j) => (
              <li key={j.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                <TeamBadge nombre={j.equipo} color={j.color} logoUrl={j.logo} size={26} />
                <span className="flex-1 min-w-0">
                  <span className="font-semibold text-ink-900">{j.nombre} {j.apellido}</span>
                  <span className="text-ink-500"> · {j.equipo}</span>
                </span>
                <span className="text-xs font-semibold text-amber-800 bg-amber-100 rounded-full px-2.5 py-0.5">{tipo(j)}</span>
                <Link href={`/admin/jugadores?equipo=${j.equipoId}&pendientes=1`}
                  className="text-xs font-bold text-white bg-azul-600 hover:bg-azul-800 rounded-lg px-3 py-1.5">
                  Revisar
                </Link>
              </li>
            ))}
          </ul>
          {jugadores.length > visibles.length && (
            <Link href="/admin/jugadores?pendientes=1" className="block mt-2 text-sm font-semibold text-amber-900 hover:underline">
              Ver los {jugadores.length} pendientes <Icono nombre="flecha-der" />
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

function Contador({ n, titulo, detalle, href, icon }: { n: number; titulo: string; detalle: string; href: string; icon: IconName }) {
  const activo = n > 0;
  return (
    <Link href={href}
      className={`flex items-center gap-3 rounded-xl px-4 py-3 border transition ${activo ? "bg-white border-amber-300 hover:border-amber-500 hover:shadow" : "bg-white/50 border-amber-100 opacity-60"}`}>
      <span className={`w-11 h-11 rounded-lg flex items-center justify-center shrink-0 ${activo ? "bg-amber-500 text-white" : "bg-ink-100 text-ink-400"}`}>
        <Icon name={icon} className="w-5 h-5" />
      </span>
      <span className="min-w-0">
        <span className={`block text-2xl font-bold leading-none ${activo ? "text-amber-900" : "text-ink-400"}`}>{n}</span>
        <span className="block text-sm font-semibold text-ink-800 mt-1">{titulo}</span>
        <span className="block text-xs text-ink-500 truncate">{detalle}</span>
      </span>
    </Link>
  );
}

type MiPartido = {
  id: string; jornada: number; ronda: string | null; fecha: string; hora: string; grupo: string | null;
  torneo: { nombre: string }; cancha: { nombre: string } | null;
  equipoLocal: { nombre: string; colorLocal: string; logoUrl: string | null };
  equipoVisitante: { nombre: string; colorLocal: string; logoUrl: string | null };
};

/** Próximos partidos del capitán o árbitro: el más cercano en grande y los demás en lista. */
function MisPartidos({ partidos, hoy, cedula }: { partidos: MiPartido[]; hoy: string; cedula?: boolean }) {
  const [sig, ...resto] = partidos;
  const equipo = (e: MiPartido["equipoLocal"]) => (
    <span className="flex flex-col items-center gap-2 min-w-0 text-center">
      <TeamBadge nombre={e.nombre} color={e.colorLocal} logoUrl={e.logoUrl} size={56} />
      <span className="text-sm font-bold text-ink-900 leading-tight">{e.nombre}</span>
    </span>
  );
  return (
    <div className="p-4 space-y-3">
      <div className="rounded-xl bg-azul-600/5 border border-azul-600/20 p-4">
        <p className="text-center text-xs font-semibold text-ink-500">
          {etiquetaJornada(sig)}{sig.grupo ? ` · Grupo ${sig.grupo}` : ""} · {sig.torneo.nombre}
        </p>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 my-3">
          {equipo(sig.equipoLocal)}
          <span className="text-center">
            <span className="block brand-title text-2xl text-ink-900">{sig.hora}</span>
            <span className="block text-xs font-bold text-azul-700">{sig.fecha === hoy ? "Hoy" : fmtFechaCorta(sig.fecha)}</span>
          </span>
          {equipo(sig.equipoVisitante)}
        </div>
        <p className="text-center text-sm text-ink-600">{sig.cancha?.nombre ?? "Cancha por definir"}</p>
        {cedula && (
          <a href={`/api/cedula/${sig.id}`} target="_blank" rel="noopener"
            className="mt-3 mx-auto w-full sm:w-auto sm:max-w-xs flex items-center justify-center gap-1.5 rounded-xl border-2 border-azul-600 px-4 py-2 text-sm font-bold text-azul-600 hover:bg-azul-600 hover:text-white">
            <Icono nombre="imprimir" /> Cédula
          </a>
        )}
      </div>
      {resto.length > 0 && (
        <ul className="divide-y divide-ink-100 rounded-xl border border-ink-100">
          {resto.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-3 py-2.5">
              <span className="w-20 shrink-0 text-xs text-ink-500 leading-tight">
                <span className="block font-bold text-ink-900">{p.hora}</span>{p.fecha === hoy ? "Hoy" : fmtFechaCorta(p.fecha)}
              </span>
              <span className="min-w-0 flex-1 text-sm font-semibold text-ink-900">
                {p.equipoLocal.nombre} vs {p.equipoVisitante.nombre}
                <span className="block text-xs font-normal text-ink-500">{etiquetaJornada(p)} · {p.cancha?.nombre ?? "Cancha por definir"}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
