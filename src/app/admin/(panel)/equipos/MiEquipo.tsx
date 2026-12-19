import { Icono } from "@/components/Icono";
import Link from "next/link";
import { and, count, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { db, tables as t } from "@/db";
import { computeStandings } from "@/lib/stats";
import { fmtFechaCorta, hoyMexico, plural } from "@/lib/format";
import { RAMA } from "@/lib/labels";
import { Icon, type IconName } from "@/components/admin/icons";
import { PageHeader, TeamBadge, FotoAvatar } from "@/components/admin/ui";
import { etiquetaJornada, ladoGanador, marcadorPenales } from "@/lib/eliminatoria";

/** Ficha del equipo del capitán (admin de equipo): datos, torneo, forma y plantilla. */
export default async function MiEquipo({ equipoId, ligaId }: { equipoId: string; ligaId: string }) {
  const equipo = await db.query.equipos.findFirst({
    where: (e, { and, eq }) => and(eq(e.id, equipoId), eq(e.ligaId, ligaId)),
  });
  if (!equipo) return <p className="text-ink-500">No se encontró tu equipo.</p>;

  const [liga, jugadores, pendientes, pagosPend, inscripciones] = await Promise.all([
    db.query.ligas.findFirst({ where: (l, { eq }) => eq(l.id, ligaId), columns: { slug: true } }),
    db.query.jugadores.findMany({
      where: (j, { and, eq }) => and(eq(j.equipoId, equipoId), eq(j.activo, true), eq(j.aprobado, true)),
      columns: { id: true, nombre: true, apellidoPaterno: true, numero: true, posicion: true, fotoUrl: true },
      orderBy: (j, { asc }) => [asc(j.numero), asc(j.nombre)],
    }),
    db.select({ n: count() }).from(t.jugadores).where(and(
      eq(t.jugadores.equipoId, equipoId),
      or(eq(t.jugadores.aprobado, false), isNotNull(t.jugadores.fotoPendienteUrl), isNotNull(t.jugadores.cambiosPendientes)),
    )),
    db.select({ n: count() }).from(t.pagos).where(and(eq(t.pagos.equipoId, equipoId), eq(t.pagos.estado, "pendiente"))),
    db.select({ id: t.torneos.id, nombre: t.torneos.nombre, estado: t.torneos.estado, retirado: t.torneoEquipos.retirado })
      .from(t.torneoEquipos)
      .innerJoin(t.torneos, eq(t.torneoEquipos.torneoId, t.torneos.id))
      .where(and(eq(t.torneoEquipos.equipoId, equipoId), eq(t.torneos.ligaId, ligaId)))
      .orderBy(desc(sql`${t.torneos.estado} = 'en_curso'`), desc(t.torneos.fechaInicio)),
  ]);

  // Torneo de referencia: el que está en curso (o el más reciente)
  const torneo = inscripciones[0] ?? null;
  const delEquipo = or(eq(t.partidos.equipoLocalId, equipoId), eq(t.partidos.equipoVisitanteId, equipoId));
  const datos = torneo
    ? await Promise.all([
        computeStandings(torneo.id),
        db.query.partidos.findMany({
          where: (p, { and, eq, ne }) => and(eq(p.torneoId, torneo.id), ne(p.estado, "cancelado"), delEquipo),
          orderBy: (p, { asc }) => [asc(p.fecha), asc(p.hora)],
          with: { equipoLocal: true, equipoVisitante: true, cancha: { columns: { nombre: true } } },
        }),
        db.select({ jugadorId: t.goles.jugadorId, nombre: t.jugadores.nombre, apellido: t.jugadores.apellidoPaterno, n: count() })
          .from(t.goles)
          .innerJoin(t.partidos, eq(t.goles.partidoId, t.partidos.id))
          .innerJoin(t.jugadores, eq(t.goles.jugadorId, t.jugadores.id))
          .where(and(eq(t.partidos.torneoId, torneo.id), eq(t.goles.equipoId, equipoId)))
          .groupBy(t.goles.jugadorId, t.jugadores.nombre, t.jugadores.apellidoPaterno)
          .orderBy(desc(count()))
          .limit(5),
        db.select({ tipo: t.tarjetas.tipo, n: count() })
          .from(t.tarjetas)
          .innerJoin(t.partidos, eq(t.tarjetas.partidoId, t.partidos.id))
          .where(and(eq(t.partidos.torneoId, torneo.id), eq(t.tarjetas.equipoId, equipoId)))
          .groupBy(t.tarjetas.tipo),
      ])
    : null;
  const [tabla, partidos, goleadores, tarjetas] = datos ?? [[], [], [], []];

  const fila = tabla.find((r) => r.equipoId === equipoId);
  // 0 = eliminación directa: no hay tabla de posiciones
  const posicion = fila?.posicion || null;
  const directa = fila != null && !posicion;
  const tamTabla = fila?.grupo ? tabla.filter((r) => r.grupo === fila.grupo).length : tabla.length;
  const hoy = hoyMexico();
  const jugados = partidos.filter((p) => p.estado === "finalizado");
  const proximo = partidos.find((p) => p.estado === "programado" && p.fecha >= hoy);
  const ultimos = jugados.slice(-5).reverse();
  const resultado = (p: (typeof partidos)[number]) => {
    const local = p.equipoLocalId === equipoId;
    const gana = ladoGanador(p);
    return !gana ? "E" : (gana === "local") === local ? "G" : "P";
  };
  const amarillas = tarjetas.find((x) => x.tipo === "amarilla")?.n ?? 0;
  const rojas = tarjetas.find((x) => x.tipo === "roja")?.n ?? 0;
  const categoria = equipo.categoriaLibre
    ? "Libre"
    : equipo.categoriaAnioMin && equipo.categoriaAnioMax ? `${equipo.categoriaAnioMin}–${equipo.categoriaAnioMax}` : "—";

  const tiles: { icon: IconName; value: string | number; label: string; accent: string }[] = [
    { icon: "jugadores", value: jugadores.length, label: "Jugadores activos", accent: "border-l-lima-500 text-lima-800 bg-lima-500/15" },
    { icon: "estadisticas", value: posicion ? `${posicion}°` : "—", label: posicion ? `Lugar de ${tamTabla}${fila?.grupo ? ` en el grupo ${fila.grupo}` : ""}` : directa ? "Eliminación directa, sin tabla" : "Sin torneo", accent: "border-l-azul-600 text-azul-600 bg-azul-600/10" },
    { icon: "torneos", value: (directa ? fila?.gf : fila?.pts) ?? 0, label: directa ? "Goles a favor" : "Puntos", accent: "border-l-azul-400 text-azul-400 bg-azul-400/10" },
    { icon: "calendario", value: fila?.pj ?? 0, label: "Partidos jugados", accent: "border-l-ink-700 text-ink-700 bg-ink-700/10" },
  ];

  return (
    <div>
      <PageHeader title="Mi equipo" subtitle="La ficha del equipo que administras" />

      {/* Ficha principal */}
      <section className="bg-white rounded-2xl border border-ink-200 shadow-sm overflow-hidden mb-6">
        <div className="h-3 border-b border-ink-100" style={{ background: `linear-gradient(90deg, ${equipo.colorLocal} 50%, ${equipo.colorVisitante} 50%)` }} />
        <div className="p-5 md:p-7 flex flex-col md:flex-row gap-6 md:items-center">
          <div className="flex items-center gap-5 min-w-0 flex-1">
            {equipo.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={equipo.logoUrl} alt={`Escudo de ${equipo.nombre}`}
                className="w-24 h-24 md:w-32 md:h-32 rounded-2xl object-contain bg-white border border-ink-100 shrink-0" />
            ) : (
              <span className="w-24 h-24 md:w-32 md:h-32 rounded-2xl flex items-center justify-center text-3xl md:text-4xl font-black text-white shrink-0"
                style={{ backgroundColor: equipo.colorLocal }}>
                {equipo.nombre.split(" ").map((w) => w[0]).join("").substring(0, 2).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <h2 className="brand-title text-2xl md:text-4xl text-ink-900 break-words">{equipo.nombre}</h2>
              <div className="mt-2 flex flex-wrap gap-2 text-xs font-semibold">
                <span className="px-2.5 py-1 rounded-full bg-ink-100 text-ink-700">{RAMA[equipo.rama] ?? equipo.rama}</span>
                <span className="px-2.5 py-1 rounded-full bg-ink-100 text-ink-700">Categoría {categoria}</span>
                <span className={`px-2.5 py-1 rounded-full ${equipo.activo ? "bg-lima-500/20 text-lima-800" : "bg-ink-100 text-ink-500"}`}>
                  {equipo.activo ? "Activo" : "Inactivo"}
                </span>
                {torneo && (
                  <span className="px-2.5 py-1 rounded-full bg-azul-600/10 text-azul-700">
                    {torneo.nombre}{torneo.retirado ? " (baja)" : ""}
                  </span>
                )}
              </div>
              <div className="mt-3 flex items-center gap-2 text-xs text-ink-500">
                <span className="w-4 h-4 rounded-full border border-ink-200" style={{ backgroundColor: equipo.colorLocal }} /> Local
                <span className="w-4 h-4 rounded-full border border-ink-200 ml-2" style={{ backgroundColor: equipo.colorVisitante }} /> Visitante
              </div>
            </div>
          </div>
          <dl className="grid grid-cols-2 md:grid-cols-1 gap-x-6 gap-y-2 text-sm md:min-w-56 md:border-l md:border-ink-100 md:pl-6">
            <Dato label="Entrenador" valor={equipo.entrenador} />
            <Dato label="Teléfono" valor={equipo.telefono} />
            <Dato label="Correo" valor={equipo.email} />
            <Dato label="Horario fijo" valor={equipo.horarioFijo ? `${equipo.horarioFijo} h` : ""} />
          </dl>
        </div>
        <div className="px-5 md:px-7 py-3 bg-ink-50 border-t border-ink-100 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <Link href="/admin/jugadores" className="font-semibold text-azul-600 hover:text-azul-800">Administrar jugadores <Icono nombre="flecha-der" /></Link>
          <a href={`/api/credenciales/${equipo.id}`} target="_blank" rel="noopener"
            className="font-semibold text-azul-600 hover:text-azul-800"><Icono nombre="imprimir" /> Credenciales (PDF)</a>
          {liga && (
            <a href={`/${liga.slug}/equipos/${equipo.id}`} target="_blank" rel="noopener noreferrer"
              className="font-semibold text-azul-600 hover:text-azul-800">Ver perfil público <Icono nombre="externo" /></a>
          )}
          <span className="text-ink-400 text-xs self-center md:ml-auto">Para cambiar datos del equipo, pídelo a la liga.</span>
        </div>
      </section>

      {(pendientes[0].n > 0 || pagosPend[0].n > 0) && (
        <div className="flex flex-wrap gap-3 mb-6">
          {pendientes[0].n > 0 && (
            <Link href="/admin/jugadores" className="flex items-center gap-2 bg-amber-50 border border-amber-300 text-amber-800 rounded-xl px-4 py-2.5 text-sm font-semibold hover:bg-amber-100">
              <Icon name="jugadores" className="w-4 h-4" />
              {plural(pendientes[0].n, "jugador o cambio", "jugadores o cambios")} esperando aprobación de la liga
            </Link>
          )}
          {pagosPend[0].n > 0 && (
            <Link href="/admin/pagos" className="flex items-center gap-2 bg-amber-50 border border-amber-300 text-amber-800 rounded-xl px-4 py-2.5 text-sm font-semibold hover:bg-amber-100">
              <Icon name="pagos" className="w-4 h-4" />
              {plural(pagosPend[0].n, "pago pendiente", "pagos pendientes")}
            </Link>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {tiles.map((s) => {
          const [border, text, bg] = s.accent.split(" ");
          return (
            <div key={s.label} className={`bg-white rounded-xl p-5 border border-ink-200 border-l-4 shadow-sm ${border}`}>
              <div className={`w-10 h-10 rounded-lg ${text} ${bg} flex items-center justify-center mb-3`}>
                <Icon name={s.icon} className="w-5 h-5" />
              </div>
              <div className="text-2xl font-bold">{s.value}</div>
              <div className="text-sm text-ink-500">{s.label}</div>
            </div>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-2 gap-6 mb-6">
        {/* Rendimiento */}
        <Tarjeta titulo="Rendimiento" extra={torneo?.nombre}>
          {!fila ? (
            <p className="text-sm text-ink-400">Tu equipo aún no está inscrito en un torneo.</p>
          ) : (
            <>
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 text-center">
                {([["PJ", fila.pj], ["G", fila.pg], ["E", fila.pe], ["P", fila.pp], ["GF", fila.gf], ["GC", fila.gc], ["DIF", fila.dif > 0 ? `+${fila.dif}` : fila.dif], ["PTS", fila.pts]] as const).map(([k, v]) => (
                  <div key={k} className={`rounded-lg py-2 ${k === "PTS" ? "bg-azul-600 text-white" : "bg-ink-50"}`}>
                    <div className="text-lg font-bold">{v}</div>
                    <div className={`text-[11px] font-semibold ${k === "PTS" ? "text-white/80" : "text-ink-500"}`}>{k}</div>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
                <span className="flex items-center gap-1.5">
                  <span className="text-ink-500 mr-1">Últimos:</span>
                  {ultimos.length === 0 ? <span className="text-ink-400">—</span> : ultimos.map((p) => {
                    const r = resultado(p);
                    return (
                      <span key={p.id} title={`${etiquetaJornada(p)}: ${p.equipoLocal.nombre} ${p.golesLocal}-${p.golesVisitante} ${p.equipoVisitante.nombre}`}
                        className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center ${r === "G" ? "bg-lima-500 text-ink-900" : r === "P" ? "bg-red-500 text-white" : "bg-ink-300 text-ink-800"}`}>
                        {r}
                      </span>
                    );
                  })}
                </span>
                <span className="flex items-center gap-3 text-ink-600">
                  <span className="flex items-center gap-1"><span className="w-3 h-4 rounded-sm bg-amber-400" /> {amarillas}</span>
                  <span className="flex items-center gap-1"><span className="w-3 h-4 rounded-sm bg-red-600" /> {rojas}</span>
                </span>
              </div>
            </>
          )}
        </Tarjeta>

        {/* Próximo partido */}
        <Tarjeta titulo="Próximo partido">
          {!proximo ? (
            <p className="text-sm text-ink-400">No hay partidos programados por venir.</p>
          ) : (
            <div>
              <div className="text-xs text-ink-500 mb-3">
                {etiquetaJornada(proximo)} · {fmtFechaCorta(proximo.fecha)} · {proximo.hora} h{proximo.cancha ? ` · ${proximo.cancha.nombre}` : ""}
              </div>
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                <Lado e={proximo.equipoLocal} resaltar={proximo.equipoLocalId === equipoId} />
                <span className="text-ink-400 font-bold">vs</span>
                <Lado e={proximo.equipoVisitante} resaltar={proximo.equipoVisitanteId === equipoId} derecha />
              </div>
            </div>
          )}
          {ultimos.length > 0 && (
            <div className="mt-5 pt-4 border-t border-ink-100">
              <div className="text-xs font-semibold text-ink-500 mb-2">Últimos resultados</div>
              <ul className="space-y-1.5 text-sm">
                {ultimos.slice(0, 3).map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3">
                    <span className="truncate">
                      <span className="text-ink-400 text-xs mr-2">{etiquetaJornada(p)}</span>
                      {p.equipoLocal.nombre} <strong>{p.golesLocal}-{p.golesVisitante}</strong>{marcadorPenales(p) && <span className="text-xs text-ink-500"> (pen. {marcadorPenales(p)})</span>} {p.equipoVisitante.nombre}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Tarjeta>
      </div>

      <div className="grid lg:grid-cols-[1fr_2fr] gap-6">
        {/* Goleadores */}
        <Tarjeta titulo="Goleadores del equipo" extra={torneo?.nombre}>
          {goleadores.length === 0 ? (
            <p className="text-sm text-ink-400">Aún no hay goles registrados.</p>
          ) : (
            <ol className="space-y-2">
              {goleadores.map((g, i) => (
                <li key={g.jugadorId} className="flex items-center gap-3 text-sm">
                  <span className="w-5 text-ink-400 font-semibold">{i + 1}</span>
                  <span className="flex-1 truncate">{g.nombre} {g.apellido}</span>
                  <span className="font-bold inline-flex items-center gap-1">{g.n} <Icono nombre="balon" /></span>
                </li>
              ))}
            </ol>
          )}
        </Tarjeta>

        {/* Plantilla */}
        <Tarjeta titulo={`Plantilla (${jugadores.length})`} extra={<Link href="/admin/jugadores" className="text-azul-600 hover:text-azul-800">Administrar <Icono nombre="flecha-der" /></Link>}>
          {jugadores.length === 0 ? (
            <p className="text-sm text-ink-400">Aún no hay jugadores aprobados.</p>
          ) : (
            <ul className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">
              {jugadores.map((j) => (
                <li key={j.id} className="flex items-center gap-2.5 bg-ink-50 rounded-lg px-3 py-2 min-w-0">
                  <FotoAvatar nombre={`${j.nombre} ${j.apellidoPaterno}`} fotoUrl={j.fotoUrl} size={30} />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium truncate">{j.nombre} {j.apellidoPaterno}</span>
                    <span className="block text-xs text-ink-500">
                      {j.numero != null ? `#${j.numero}` : "Sin número"}{j.posicion ? ` · ${j.posicion}` : ""}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
      </div>
    </div>
  );
}

function Dato({ label, valor }: { label: string; valor: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-500">{label}</dt>
      <dd className="font-medium text-ink-900 truncate">{valor || "—"}</dd>
    </div>
  );
}

function Tarjeta({ titulo, extra, children }: { titulo: string; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="bg-white rounded-xl border border-ink-200 shadow-sm">
      <h3 className="px-5 py-3.5 border-b border-ink-100 font-bold flex items-center justify-between gap-3">
        <span>{titulo}</span>
        {extra && <span className="text-xs font-semibold text-ink-500 truncate">{extra}</span>}
      </h3>
      <div className="p-5">{children}</div>
    </section>
  );
}

function Lado({ e, resaltar, derecha = false }: {
  e: { nombre: string; colorLocal: string; logoUrl: string | null }; resaltar: boolean; derecha?: boolean;
}) {
  return (
    <span className={`flex items-center gap-2.5 min-w-0 ${derecha ? "flex-row-reverse text-right" : ""}`}>
      <TeamBadge nombre={e.nombre} color={e.colorLocal} logoUrl={e.logoUrl} size={40} />
      <span className={`truncate ${resaltar ? "font-bold text-ink-900" : "text-ink-700"}`}>{e.nombre}</span>
    </span>
  );
}
