"use client";
import { useState, useMemo, useActionState, useEffect, useTransition, type ReactNode } from "react";
import { Icono, TarjetaIcono } from "@/components/Icono";
import { BarraFiltros, FiltroSelect, FiltroTorneo, FiltroVista } from "@/components/admin/Filtros";
import {
  PageHeader, SubmitButton, Modal, Field, inputCls, FormError, EmptyState, Badge, TeamBadge, toggleCls
} from "@/components/admin/ui";
import { fmtFechaCorta, fmtFechaHora, plural } from "@/lib/format";
import { POSICIONES } from "@/lib/posiciones";
import { etiquetaDeJornada, etiquetaJornada, etiquetaJornadaLarga, marcadorPenales, nombreRonda } from "@/lib/eliminatoria";
import { guardarFicha, crearJugadorDesdeFicha, type ActionState } from "./actions";

const NUEVO = "__nuevo__";

interface EquipoMini { id: string; nombre: string; colorLocal: string }
// Como viene de la base: un renglón por gol (minuto quedó en desuso)
interface GolInput { jugadorId: string; equipoId: string; minuto: number }
// Como se captura: un renglón por jugador con su cantidad de goles
interface GolCaptura { jugadorId: string; equipoId: string; cantidad: number }
interface TarjetaInput { jugadorId: string; equipoId: string; minuto: number; tipo: "amarilla" | "roja" }

/** Agrupa los goles guardados (renglón por gol) en capturas por jugador. */
function agruparGoles(goles: GolInput[]): GolCaptura[] {
  const mapa = new Map<string, GolCaptura>();
  for (const g of goles) {
    const clave = `${g.equipoId}|${g.jugadorId}`;
    const previo = mapa.get(clave);
    if (previo) previo.cantidad++;
    else mapa.set(clave, { jugadorId: g.jugadorId, equipoId: g.equipoId, cantidad: 1 });
  }
  return [...mapa.values()];
}
export interface PartidoFicha {
  id: string; torneo: string; jornada: number; fecha: string; hora: string;
  torneoId: string;
  /** Grupo del partido (fase de grupos); null = torneo sin grupos */
  grupo: string | null;
  /** Eliminatoria: ronda y penales (si hubo empate) */
  ronda: string | null; penalesLocal: number | null; penalesVisitante: number | null;
  /** El torneo tiene plantilla guardada (se finalizó alguna vez): sus fichas usan esa lista */
  plantilla: boolean;
  estado: string; golesLocal: number | null; golesVisitante: number | null;
  fichaCompletada: boolean; fichaFechaCaptura: string | null; observaciones: string;
  local: EquipoMini; visitante: EquipoMini;
  goles: GolInput[]; tarjetas: TarjetaInput[];
}
export interface JugadorOpcion {
  id: string; equipoId: string; nombre: string;
  /** Solo vale en ese torneo (plantilla guardada, o jugó ahí con ese equipo) */
  torneoId?: string;
}

export default function FichaClient({ partidos, jugadores, soloLectura = false, abrir }: {
  partidos: PartidoFicha[]; jugadores: JugadorOpcion[];
  /** Historial: sin capturar ni editar, sin encabezado propio ni bloque Hoy */
  soloLectura?: boolean;
  /** Abre directo la captura de este partido (p. ej. desde el inicio del árbitro) */
  abrir?: string;
}) {
  // Fecha local del navegador (suficiente para distinguir "por jugar")
  const hoy = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }, []);
  // Ficha atrasada: el partido ya se jugó y no se ha capturado
  const atrasada = (p: PartidoFicha) => !p.fichaCompletada && p.estado !== "suspendido" && p.fecha <= hoy;

  // Torneos con sus fichas atrasadas; se abre en el que tenga más pendientes
  const torneos = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const p of partidos) mapa.set(p.torneo, (mapa.get(p.torneo) ?? 0) + (atrasada(p) ? 1 : 0));
    return [...mapa].sort((a, b) => a[0].localeCompare(b[0], "es"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partidos, hoy]);
  const [torneoFiltro, setTorneoFiltro] = useState(() => {
    if (torneos.length <= 1) return torneos[0]?.[0] ?? "";
    const conMas = [...torneos].sort((a, b) => b[1] - a[1])[0];
    return conMas && conMas[1] > 0 ? conMas[0] : "";
  });
  const [filtro, setFiltro] = useState<"pendientes" | "completadas" | "todos">(soloLectura ? "todos" : "pendientes");
  const [jornadaFiltro, setJornadaFiltro] = useState("");
  const [equipoFiltro, setEquipoFiltro] = useState("");
  // Jornadas abiertas/cerradas a mano (clave torneo|jornada)
  const [abiertas, setAbiertas] = useState<Record<string, boolean>>({});
  const [target, setTarget] = useState<PartidoFicha | null>(
    () => (abrir && !soloLectura ? partidos.find((p) => p.id === abrir) ?? null : null)
  );
  const [ver, setVer] = useState<PartidoFicha | null>(null);

  const delTorneo = useMemo(
    () => (torneoFiltro ? partidos.filter((p) => p.torneo === torneoFiltro) : partidos),
    [partidos, torneoFiltro]
  );
  const jornadas = useMemo(
    () => [...new Set(delTorneo.map((p) => p.jornada))].sort((a, b) => a - b),
    [delTorneo]
  );
  // Equipos que juegan en el torneo elegido (o en todos)
  const equipos = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const p of delTorneo) { mapa.set(p.local.id, p.local.nombre); mapa.set(p.visitante.id, p.visitante.nombre); }
    return [...mapa].sort((a, b) => a[1].localeCompare(b[1], "es"));
  }, [delTorneo]);

  // Filtros de torneo/jornada/equipo (sin el de estado: sirve para los contadores)
  const base = useMemo(() => delTorneo.filter((p) => {
    if (jornadaFiltro && p.jornada !== Number(jornadaFiltro)) return false;
    if (equipoFiltro && p.local.id !== equipoFiltro && p.visitante.id !== equipoFiltro) return false;
    return true;
  }), [delTorneo, jornadaFiltro, equipoFiltro]);
  const cuenta = {
    pendientes: base.filter((p) => !p.fichaCompletada).length,
    completadas: base.filter((p) => p.fichaCompletada).length,
    todos: base.length,
  };
  const visibles = base.filter((p) =>
    filtro === "todos" ? true : filtro === "pendientes" ? !p.fichaCompletada : p.fichaCompletada
  );

  // Agrupado: torneo → jornada (ascendente) → fecha y hora
  const grupos = useMemo(() => {
    const crono = (p: PartidoFicha) => `${p.fecha} ${p.hora}`;
    const porTorneo = new Map<string, Map<number, PartidoFicha[]>>();
    for (const p of [...visibles].sort((a, b) => a.jornada - b.jornada || crono(a).localeCompare(crono(b)))) {
      const t = porTorneo.get(p.torneo) ?? new Map<number, PartidoFicha[]>();
      t.set(p.jornada, [...(t.get(p.jornada) ?? []), p]);
      porTorneo.set(p.torneo, t);
    }
    return [...porTorneo].sort((a, b) => a[0].localeCompare(b[0], "es"));
  }, [visibles]);
  // Avance de cada jornada con TODOS sus partidos (no solo los filtrados)
  const avance = (torneo: string, jornada: number) => {
    const todos = partidos.filter((p) => p.torneo === torneo && p.jornada === jornada);
    return { hechas: todos.filter((p) => p.fichaCompletada).length, total: todos.length, desde: todos.map((p) => p.fecha).sort()[0] };
  };
  const hoyLista = soloLectura || filtro === "completadas" ? [] : visibles.filter((p) => p.fecha === hoy);

  const totalAtrasadas = torneos.reduce((acc, [, n]) => acc + n, 0);
  const atrasadasOtros = torneos.reduce((acc, [tn, n]) => acc + (tn === torneoFiltro ? 0 : n), 0);
  const cambiarTorneo = (tn: string) => {
    setTorneoFiltro(tn);
    setJornadaFiltro("");
    // Conserva el equipo si también juega en el torneo elegido
    if (tn && equipoFiltro && !partidos.some((p) => p.torneo === tn && (p.local.id === equipoFiltro || p.visitante.id === equipoFiltro))) {
      setEquipoFiltro("");
    }
  };

  // Nombre corto del jugador (sin "#número") para el resumen de la ficha
  const nombres = useMemo(
    () => new Map(jugadores.map((j) => [j.id, j.nombre.replace(/^#\d+\s+/, "")])),
    [jugadores]
  );
  // Goleadores y tarjetas de un equipo en una ficha ya capturada
  const resumen = (p: PartidoFicha, equipoId: string, derecha: boolean) => {
    if (!p.fichaCompletada) return null;
    const goles = agruparGoles(p.goles.filter((g) => g.equipoId === equipoId)).sort((a, b) => b.cantidad - a.cantidad);
    const marcador = (equipoId === p.local.id ? p.golesLocal : p.golesVisitante) ?? 0;
    const sinJugador = Math.max(0, marcador - goles.reduce((acc, g) => acc + g.cantidad, 0));
    const tarjetas = p.tarjetas.filter((c) => c.equipoId === equipoId)
      .sort((a, b) => (a.tipo === b.tipo ? 0 : a.tipo === "roja" ? -1 : 1));
    if (!goles.length && !sinJugador && !tarjetas.length) return null;
    const nombre = (id: string) => nombres.get(id) ?? "Jugador dado de baja";
    return (
      <span className={`mt-1 flex flex-col gap-0.5 text-[11px] leading-snug text-ink-500 ${derecha ? "items-end text-right" : ""}`}>
        {(goles.length > 0 || sinJugador > 0) && (
          <span>
            {/* Equipo de la derecha: ícono a la derecha del nombre */}
            {!derecha && <><Icono nombre="balon" className="text-ink-700" />{" "}</>}
            {goles.map((g) => `${nombre(g.jugadorId)}${g.cantidad > 1 ? ` ×${g.cantidad}` : ""}`)
              .concat(sinJugador ? [`${sinJugador > 1 ? `×${sinJugador} ` : ""}sin jugador`] : []).join(", ")}
            {derecha && <>{" "}<Icono nombre="balon" className="text-ink-700" /></>}
          </span>
        )}
        {tarjetas.length > 0 && (
          <span className={`flex flex-wrap gap-x-2 gap-y-0.5 ${derecha ? "justify-end" : ""}`}>
            {tarjetas.map((c, i) => (
              <span key={i} className={`inline-flex items-center gap-1 ${derecha ? "flex-row-reverse" : ""}`}>
                <span className={`inline-block w-2 h-2.5 rounded-[2px] ${c.tipo === "roja" ? "bg-red-600" : "bg-amber-400"}`} />
                {nombre(c.jugadorId)}
              </span>
            ))}
          </span>
        )}
      </span>
    );
  };

  // fechaJornada: la fecha del encabezado; solo se repite si el partido es otro día
  const fila = (p: PartidoFicha, conTorneo = false, fechaJornada?: string) => (
    <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 hover:bg-ink-50/60">
      {/* En celular: equipos en el primer renglón; hora, estado y botones abajo */}
      <span className="order-2 sm:order-none sm:w-14 shrink-0 text-xs text-ink-500 leading-tight">
        <span className="font-semibold text-ink-700">{p.hora}</span>
        {p.fecha !== fechaJornada && <span className="sm:block"> · {fmtFechaCorta(p.fecha)}</span>}
        {/* En celular el grupo va junto a la hora (en escritorio, junto al estado) */}
        {p.grupo && <span className="sm:hidden ml-1.5"><Badge tone="azul">Grupo {p.grupo}</Badge></span>}
      </span>
      <span className="order-1 sm:order-none basis-full sm:basis-0 flex-1 min-w-0 sm:min-w-[220px] grid grid-cols-[1fr_auto_1fr] items-start gap-2">
        <span className="min-w-0">
          <span className="flex items-center gap-2 min-w-0">
            <TeamBadge nombre={p.local.nombre} color={p.local.colorLocal} size={24} />
            <span className="text-sm font-semibold text-ink-900 truncate">{p.local.nombre}</span>
          </span>
          {resumen(p, p.local.id, false)}
        </span>
        {p.fichaCompletada
          ? <span className="font-bold text-ink-900 tabular-nums leading-6 text-center">
              {p.golesLocal} - {p.golesVisitante}
              {marcadorPenales(p) && <span className="block text-[11px] leading-tight font-semibold text-ink-500">Pen. {marcadorPenales(p)}</span>}
            </span>
          : <span className="text-ink-400 text-xs leading-6">vs</span>}
        <span className="min-w-0">
          <span className="flex items-center gap-2 min-w-0 justify-end">
            <span className="text-sm font-semibold text-ink-900 truncate text-right">{p.visitante.nombre}</span>
            <TeamBadge nombre={p.visitante.nombre} color={p.visitante.colorLocal} size={24} />
          </span>
          {resumen(p, p.visitante.id, true)}
        </span>
      </span>
      <span className="order-3 sm:order-none flex items-center gap-2 ml-auto">
        {conTorneo && <span className="text-xs text-ink-500 hidden sm:inline">{p.torneo} · {etiquetaJornada(p)}</span>}
        {p.grupo && <span className="hidden sm:inline-flex"><Badge tone="azul">Grupo {p.grupo}</Badge></span>}
        {p.ronda === "tercer_lugar" && !conTorneo && <Badge tone="azul">{nombreRonda(p.ronda)}</Badge>}
        <span className="w-24 flex justify-end">
          {/* "Por jugar" (fecha futura) no es lo mismo que una ficha atrasada */}
          {p.fichaCompletada
            ? <Badge tone="lima">Completada</Badge>
            : p.estado === "suspendido"
            ? <Badge tone="gris">Suspendido</Badge>
            : p.fecha > hoy
            ? <Badge tone="azul">Por jugar</Badge>
            : <Badge tone="ambar">Pendiente</Badge>}
        </span>
        {/* Cédula arbitral en PDF: en blanco antes del partido, llena si ya se capturó */}
        <a href={`/api/cedula/${p.id}`} target="_blank" rel="noopener"
          title="Cédula arbitral en PDF para imprimir o compartir"
          className="inline-flex items-center gap-1 rounded-lg border-2 border-ink-200 px-2.5 py-1.5 text-xs font-bold text-ink-700 hover:border-azul-600 hover:text-azul-600 transition">
          <Icono nombre="imprimir" /> Cédula
        </a>
        {p.fichaCompletada && (
          <button onClick={() => setVer(p)}
            className="rounded-lg border-2 border-azul-600 px-3 py-1.5 text-xs font-bold text-azul-600 hover:bg-azul-600 hover:text-white transition">
            Ver
          </button>
        )}
        {!soloLectura && (
          <button onClick={() => setTarget(p)}
            className="rounded-lg border-2 border-azul-600 bg-azul-600 hover:bg-azul-700 hover:border-azul-700 px-3 py-1.5 text-xs font-bold text-white transition min-w-20">
            {p.fichaCompletada ? "Editar" : "Capturar"}
          </button>
        )}
      </span>
    </li>
  );

  return (
    <div>
      <PageHeader title={soloLectura ? "" : "Ficha Arbitral"} subtitle={soloLectura ? undefined : "Captura de resultados, goles y tarjetas"} />

      <BarraFiltros onLimpiar={jornadaFiltro || equipoFiltro ? () => { setJornadaFiltro(""); setEquipoFiltro(""); } : null}>
        {torneos.length > 1 && (
          <FiltroTorneo
            torneos={torneos.map(([tn, n]) => ({ id: tn, nombre: tn, detalle: n > 0 ? plural(n, "atrasada") : undefined }))}
            valor={torneoFiltro}
            onCambiar={cambiarTorneo}
            todos={{ detalle: totalAtrasadas > 0 ? plural(totalAtrasadas, "atrasada") : undefined }}
          />
        )}
        {!soloLectura && (
          <FiltroVista valor={filtro} onCambiar={setFiltro} opciones={[
            { value: "pendientes", label: "Pendientes", cuenta: cuenta.pendientes },
            { value: "completadas", label: "Completadas", cuenta: cuenta.completadas },
            { value: "todos", label: "Todos", cuenta: cuenta.todos },
          ]} />
        )}
        <FiltroSelect etiqueta="Jornada" todos="Todas" ancho="sm" valor={jornadaFiltro} onCambiar={setJornadaFiltro}
          opciones={jornadas.map((j) => ({ value: String(j), label: etiquetaDeJornada(delTorneo, j, true) }))} />
        <FiltroSelect etiqueta="Equipo" todos="Todos los equipos" valor={equipoFiltro} onCambiar={setEquipoFiltro}
          opciones={equipos.map(([id, nombre]) => ({ value: id, label: nombre }))} />
      </BarraFiltros>

      {/* Fichas atrasadas en otros torneos: antes se veían en las pestañas */}
      {torneoFiltro && atrasadasOtros > 0 && (
        <button type="button" onClick={() => cambiarTorneo("")}
          className="-mt-2 mb-5 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-200">
          <Icono nombre="alerta" /> {plural(atrasadasOtros, "ficha atrasada", "fichas atrasadas")} en otros torneos · Ver todos
        </button>
      )}

      {hoyLista.length > 0 && (
        <section className="mb-6 rounded-xl border-2 border-azul-600 bg-azul-600/5 overflow-hidden">
          <h3 className="px-4 py-2.5 font-bold text-azul-700 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-azul-600" /> Hoy
            <span className="text-xs font-semibold text-ink-500">· {plural(hoyLista.length, "partido")}</span>
          </h3>
          <ul className="bg-white divide-y divide-ink-100 border-t border-azul-600/20">
            {[...hoyLista].sort((a, b) => a.hora.localeCompare(b.hora)).map((p) => fila(p, true, hoy))}
          </ul>
        </section>
      )}

      {visibles.length === 0 ? (
        <div className="bg-white rounded-xl border border-ink-200 shadow-sm">
          <EmptyState icon="ficha" text={filtro === "pendientes" ? "No hay fichas pendientes" : "Sin partidos"} />
          {filtro === "pendientes" && cuenta.completadas > 0 && (
            <p className="-mt-10 pb-10 text-center">
              <button onClick={() => setFiltro("completadas")} className="text-sm font-semibold text-azul-600 hover:text-azul-800">
                Ver las {cuenta.completadas} completadas <Icono nombre="flecha-der" />
              </button>
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          {grupos.map(([torneo, porJornada]) => (
            <section key={torneo}>
              {(!torneoFiltro || grupos.length > 1) && (
                <h3 className="brand-title text-lg text-ink-900 mb-3">{torneo}</h3>
              )}
              <div className="space-y-3">
                {[...porJornada].map(([j, lista]) => {
                  const a = avance(torneo, j);
                  const completa = a.hechas === a.total;
                  const clave = `${torneo}|${j}`;
                  // Cerradas de inicio: jornadas ya completas en la vista "Todos"
                  const abierta = abiertas[clave] ?? (soloLectura || Boolean(jornadaFiltro) || filtro !== "todos" || !completa);
                  return (
                    <div key={clave} className="bg-white rounded-xl border border-ink-200 shadow-sm overflow-hidden">
                      <button
                        onClick={() => setAbiertas((x) => ({ ...x, [clave]: !abierta }))}
                        aria-expanded={abierta}
                        className="w-full flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-ink-50"
                      >
                        <span className="w-7 h-7 -ml-1 shrink-0 rounded-lg bg-ink-100 text-ink-600 flex items-center justify-center" aria-hidden>
                          <svg viewBox="0 0 24 24" className={`w-5 h-5 transition-transform ${abierta ? "rotate-90" : ""}`} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                            <path d="M9 6l6 6-6 6" />
                          </svg>
                        </span>
                        <span className="font-bold text-ink-900">{etiquetaDeJornada(lista, j, true)}</span>
                        {a.desde && <span className="text-xs text-ink-500">{fmtFechaCorta(a.desde)}</span>}
                        <span className={`ml-auto text-xs font-semibold flex items-center gap-1.5 ${completa ? "text-lima-800" : a.hechas ? "text-amber-700" : "text-ink-500"}`}>
                          <span className={`w-2 h-2 rounded-full ${completa ? "bg-lima-500" : a.hechas ? "bg-amber-400" : "bg-ink-300"}`} />
                          {completa && <Icono nombre="check" />}{a.hechas} de {a.total} capturadas
                        </span>
                      </button>
                      {abierta && <ul className="divide-y divide-ink-100 border-t border-ink-100">{lista.map((p) => fila(p, false, a.desde))}</ul>}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {target && (
        <FichaModal
          partido={target}
          jugadores={jugadores}
          onClose={() => setTarget(null)}
        />
      )}

      {ver && (
        <FichaVista
          partido={ver}
          jugadores={jugadores}
          onClose={() => setVer(null)}
          onEditar={soloLectura ? undefined : () => { setTarget(ver); setVer(null); }}
        />
      )}
    </div>
  );
}

/** Vista de solo lectura de una ficha completada. */
function FichaVista({ partido, jugadores, onClose, onEditar }: {
  partido: PartidoFicha; jugadores: JugadorOpcion[]; onClose: () => void; onEditar?: () => void;
}) {
  const nombreDe = (id: string) => jugadores.find((j) => j.id === id)?.nombre ?? "Jugador dado de baja";
  const equipoDe = (id: string) =>
    id === partido.local.id ? partido.local : partido.visitante;
  const golesAgrupados = agruparGoles(partido.goles).sort((a, b) => b.cantidad - a.cantidad);
  // Triunfo por default: los goles sin goleador solo viven en el marcador
  const sinJugador = Math.max(0, (partido.golesLocal ?? 0) + (partido.golesVisitante ?? 0) - partido.goles.length);
  const totalGoles = partido.goles.length + sinJugador;
  const tarjetasOrdenadas = [...partido.tarjetas].sort((a, b) => a.minuto - b.minuto);

  return (
    <Modal open onClose={onClose} title={`Ficha arbitral · ${etiquetaJornadaLarga(partido)}${partido.grupo ? ` · Grupo ${partido.grupo}` : ""}`} wide>
      <div className="space-y-5">
        <div className="flex items-center justify-center gap-4 bg-ink-50 rounded-xl py-4">
          <span className="flex items-center gap-2">
            <TeamBadge nombre={partido.local.nombre} color={partido.local.colorLocal} />
            <span className="text-sm font-semibold">{partido.local.nombre}</span>
          </span>
          <span className="brand-title text-3xl text-ink-900 text-center">
            {partido.golesLocal} - {partido.golesVisitante}
            {marcadorPenales(partido) && <span className="block text-sm text-ink-500">Penales {marcadorPenales(partido)}</span>}
          </span>
          <span className="flex items-center gap-2">
            <span className="text-sm font-semibold">{partido.visitante.nombre}</span>
            <TeamBadge nombre={partido.visitante.nombre} color={partido.visitante.colorLocal} />
          </span>
        </div>
        <p className="text-xs text-ink-500 text-center -mt-2">
          {partido.torneo} · {fmtFechaCorta(partido.fecha)} {partido.hora}
          {partido.fichaFechaCaptura && <> · Capturada el {fmtFechaHora(partido.fichaFechaCaptura)}</>}
        </p>

        <section>
          <h4 className="text-sm font-bold text-ink-900 mb-2 flex items-center gap-1.5"><Icono nombre="balon" /> Goles ({totalGoles})</h4>
          {golesAgrupados.length === 0 && sinJugador === 0 ? (
            <p className="text-sm text-ink-400">Sin goles</p>
          ) : (
            <ul className="divide-y divide-ink-100 rounded-xl border border-ink-100">
              {golesAgrupados.map((g, i) => (
                <li key={i} className="flex items-center gap-3 px-4 py-2 text-sm">
                  <span className="w-12 text-xs font-bold text-ink-700 inline-flex items-center gap-1"><Icono nombre="balon" /> ×{g.cantidad}</span>
                  <TeamBadge nombre={equipoDe(g.equipoId).nombre} color={equipoDe(g.equipoId).colorLocal} size={22} />
                  <span className="font-semibold text-ink-900">{nombreDe(g.jugadorId)}</span>
                  <span className="text-xs text-ink-500 ml-auto">{equipoDe(g.equipoId).nombre}</span>
                </li>
              ))}
              {sinJugador > 0 && (
                <li className="flex items-center gap-3 px-4 py-2 text-sm">
                  <span className="w-12 text-xs font-bold text-ink-700 inline-flex items-center gap-1"><Icono nombre="balon" /> ×{sinJugador}</span>
                  <span className="text-ink-500">Sin jugador (por default)</span>
                </li>
              )}
            </ul>
          )}
        </section>

        <section>
          <h4 className="text-sm font-bold text-ink-900 mb-2">Tarjetas ({tarjetasOrdenadas.length})</h4>
          {tarjetasOrdenadas.length === 0 ? (
            <p className="text-sm text-ink-400">Sin tarjetas</p>
          ) : (
            <ul className="divide-y divide-ink-100 rounded-xl border border-ink-100">
              {tarjetasOrdenadas.map((c, i) => (
                <li key={i} className="flex items-center gap-3 px-4 py-2 text-sm">
                  <span className="w-12 text-xs font-bold text-ink-500">{c.minuto}&apos;</span>
                  <TarjetaIcono tipo={c.tipo} className="text-base" />
                  <TeamBadge nombre={equipoDe(c.equipoId).nombre} color={equipoDe(c.equipoId).colorLocal} size={22} />
                  <span className="font-semibold text-ink-900">{nombreDe(c.jugadorId)}</span>
                  <span className="text-xs text-ink-500 ml-auto">{equipoDe(c.equipoId).nombre}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {partido.observaciones && (
          <section>
            <h4 className="text-sm font-bold text-ink-900 mb-2">Observaciones</h4>
            <p className="text-sm text-ink-700 bg-ink-50 rounded-xl px-4 py-3">{partido.observaciones}</p>
          </section>
        )}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-xl border border-ink-200 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50">
            Cerrar
          </button>
          {onEditar && (
            <button onClick={onEditar} className="rounded-xl bg-azul-600 hover:bg-azul-700 px-4 py-2.5 text-sm font-bold text-white">
              Editar ficha
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

function FichaModal({ partido, jugadores: jugadoresBase, onClose }: {
  partido: PartidoFicha; jugadores: JugadorOpcion[]; onClose: () => void;
}) {
  // Jugadores dados de alta desde esta ficha (se suman a las listas al momento)
  const [agregados, setAgregados] = useState<JugadorOpcion[]>([]);
  // (al refrescarse la página el nuevo ya viene en la lista base: sin duplicar)
  const jugadores = useMemo(() => {
    const ids = new Set(jugadoresBase.map((j) => j.id));
    return [...jugadoresBase, ...agregados.filter((j) => !ids.has(j.id))];
  }, [jugadoresBase, agregados]);
  // Renglón que pidió "Agregar jugador nuevo"
  const [nuevoPara, setNuevoPara] = useState<{ tipo: "gol" | "tarjeta"; i: number; equipoId: string } | null>(null);
  const [state, formAction] = useActionState<ActionState, FormData>(guardarFicha, {});
  const [goles, setGoles] = useState<GolCaptura[]>(() => agruparGoles(partido.goles));
  const [tarjetas, setTarjetas] = useState<TarjetaInput[]>(partido.tarjetas);
  // Un triunfo por default se reconoce por sus observaciones (fichas nuevas,
  // que sí traen goles) o por marcador sin goles capturados (fichas viejas):
  // se pre-marca para que re-editar no lo pierda
  const fueDefault = partido.fichaCompletada && (
    partido.observaciones.startsWith("Partido ganado por default") ||
    (partido.goles.length === 0 && ((partido.golesLocal ?? 0) > 0 || (partido.golesVisitante ?? 0) > 0))
  );
  const [porDefault, setPorDefault] = useState<"" | "local" | "visitante">(
    fueDefault ? ((partido.golesLocal ?? 0) > (partido.golesVisitante ?? 0) ? "local" : "visitante") : ""
  );
  // Goles del ganador por default: los decide la liga (1-0, 2-0, 3-0…)
  const [golesDefault, setGolesDefault] = useState<number>(
    fueDefault ? Math.max(partido.golesLocal ?? 0, partido.golesVisitante ?? 0) || 2 : 2
  );
  // El prefijo "Partido ganado por default…" lo agrega el servidor: se quita
  // del textarea para no duplicarlo al re-guardar
  const [observaciones, setObservaciones] = useState(
    partido.observaciones.replace(/^Partido ganado por default \([0-9-]+\)\.\s*/, "")
  );
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);

  const equipos = [partido.local, partido.visitante];
  // Jugadores elegibles de un equipo en ESTE partido. Con plantilla guardada,
  // primero la plantilla del torneo y aparte la plantilla actual del equipo
  // (para sumar a alguien que faltó sin crearlo de nuevo)
  const jugadoresDe = (equipoId: string) => {
    const delEquipo = jugadores.filter((j) => j.equipoId === equipoId && (!j.torneoId || j.torneoId === partido.torneoId));
    const unicos = (l: JugadorOpcion[]) => l.filter((j, i) => l.findIndex((x) => x.id === j.id) === i);
    if (!partido.plantilla) return { torneo: unicos(delEquipo), actuales: [] };
    const torneo = unicos(delEquipo.filter((j) => j.torneoId));
    const ids = new Set(torneo.map((j) => j.id));
    return { torneo, actuales: unicos(delEquipo.filter((j) => !j.torneoId && !ids.has(j.id))) };
  };
  const opcionesJugador = (equipoId: string) => {
    const { torneo, actuales } = jugadoresDe(equipoId);
    return (
      <>
        {torneo.map((j) => <option key={j.id} value={j.id}>{j.nombre}</option>)}
        {actuales.length > 0 && (
          <optgroup label="Plantilla actual (no estaban en este torneo)">
            {actuales.map((j) => <option key={j.id} value={j.id}>{j.nombre}</option>)}
          </optgroup>
        )}
      </>
    );
  };
  const suma = (equipoId: string) =>
    goles.filter((g) => g.equipoId === equipoId).reduce((acc, g) => acc + (g.cantidad || 0), 0);
  const marcador = porDefault
    ? { local: porDefault === "local" ? golesDefault || 0 : 0, visitante: porDefault === "visitante" ? golesDefault || 0 : 0 }
    : { local: suma(partido.local.id), visitante: suma(partido.visitante.id) };
  // Eliminatoria: el empate se define en penales (alguien debe avanzar)
  const [penales, setPenales] = useState({ local: partido.penalesLocal ?? 0, visitante: partido.penalesVisitante ?? 0 });
  const conPenales = partido.ronda != null && marcador.local === marcador.visitante;
  const penalesOk = !conPenales || penales.local !== penales.visitante;
  const ganadorId = porDefault === "local" ? partido.local.id
    : porDefault === "visitante" ? partido.visitante.id : null;

  // Al activar el default (o cambiar de ganador) solo se conservan los
  // goleadores del ganador; asignar goleadores es opcional
  const elegirDefault = (lado: "" | "local" | "visitante") => {
    setPorDefault(lado);
    setNuevoPara(null);
    if (lado) {
      const id = lado === "local" ? partido.local.id : partido.visitante.id;
      setGoles((prev) => prev.filter((g) => g.equipoId === id));
    }
  };

  const payload = JSON.stringify({
    partidoId: partido.id,
    goles,
    tarjetas: porDefault ? [] : tarjetas,
    observaciones,
    porDefault: porDefault || null,
    golesDefault: porDefault ? golesDefault : null,
    penales: conPenales ? penales : null,
  });

  const setGol = (i: number, patch: Partial<GolCaptura>) =>
    setGoles((prev) => prev.map((g, idx) => {
      if (idx !== i) return g;
      const next = { ...g, ...patch };
      // Cambió de equipo → resetea jugador
      if (patch.equipoId && patch.equipoId !== g.equipoId) next.jugadorId = "";
      return next;
    }));
  const setTarjeta = (i: number, patch: Partial<TarjetaInput>) =>
    setTarjetas((prev) => prev.map((c, idx) => {
      if (idx !== i) return c;
      const next = { ...c, ...patch };
      if (patch.equipoId && patch.equipoId !== c.equipoId) next.jugadorId = "";
      return next;
    }));

  const golesValidos = goles.every((g) => g.jugadorId && g.jugadorId !== NUEVO && g.cantidad >= 1);
  const asignadosDefault = ganadorId ? suma(ganadorId) : 0;
  const filasValidas = porDefault !== ""
    ? golesValidos && ganadorId !== null && golesDefault >= 1 && golesDefault <= 30 &&
      asignadosDefault <= golesDefault && goles.every((g) => g.equipoId === ganadorId)
    : golesValidos && tarjetas.every((c) => c.jugadorId && c.jugadorId !== NUEVO);

  /** Elegir jugador en un renglón; la opción "nuevo" abre el alta rápida. */
  const elegirJugador = (tipo: "gol" | "tarjeta", i: number, equipoId: string, id: string) => {
    if (id === NUEVO) { setNuevoPara({ tipo, i, equipoId }); return; }
    if (tipo === "gol") setGol(i, { jugadorId: id }); else setTarjeta(i, { jugadorId: id });
  };
  const jugadorCreado = (j: JugadorOpcion) => {
    setAgregados((prev) => [...prev, j]);
    if (nuevoPara?.tipo === "gol") setGol(nuevoPara.i, { jugadorId: j.id });
    else if (nuevoPara) setTarjeta(nuevoPara.i, { jugadorId: j.id });
    setNuevoPara(null);
  };
  const panelNuevo = (tipo: "gol" | "tarjeta", i: number) =>
    nuevoPara && nuevoPara.tipo === tipo && nuevoPara.i === i ? (
      <NuevoJugadorFicha
        partidoId={partido.id}
        equipo={equipos.find((e) => e.id === nuevoPara.equipoId)!}
        onCreado={jugadorCreado}
        onCancelar={() => setNuevoPara(null)}
      />
    ) : null;

  return (
    <Modal open onClose={onClose} title={`Ficha: ${partido.local.nombre} vs ${partido.visitante.nombre}${partido.grupo ? ` · Grupo ${partido.grupo}` : partido.ronda ? ` · ${nombreRonda(partido.ronda)}` : ""}`} wide>
      <form action={formAction} className="space-y-5">
        <input type="hidden" name="payload" value={payload} />

        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-4 bg-ink-50 rounded-xl px-3 py-3">
          <span className="flex max-sm:flex-col items-center sm:justify-end gap-1.5 sm:gap-2 min-w-0">
            <TeamBadge nombre={partido.local.nombre} color={partido.local.colorLocal} />
            <span className="text-sm font-semibold text-center">{partido.local.nombre}</span>
          </span>
          <span className="brand-title text-4xl sm:text-2xl text-ink-900 whitespace-nowrap">{marcador.local} - {marcador.visitante}</span>
          <span className="flex max-sm:flex-col-reverse items-center gap-1.5 sm:gap-2 min-w-0">
            <span className="text-sm font-semibold text-center">{partido.visitante.nombre}</span>
            <TeamBadge nombre={partido.visitante.nombre} color={partido.visitante.colorLocal} />
          </span>
        </div>

        {/* Retiro / no presentación: triunfo por default sin goleadores */}
        <div className="rounded-xl border border-ink-200 bg-ink-50/60 px-4 py-3 space-y-2">
          <label className="flex items-center gap-2 text-sm font-semibold text-ink-800">
            <input role="switch"
              type="checkbox"
              checked={porDefault !== ""}
              onChange={(e) => elegirDefault(e.target.checked ? "local" : "")}
              className={toggleCls}
            />
            Partido ganado por default (el rival no se presentó o se retiró)
          </label>
          {porDefault !== "" && (
            <div className="flex flex-wrap items-center gap-4 pl-6">
              <span className="text-sm text-ink-600">Ganador:</span>
              {(["local", "visitante"] as const).map((lado) => (
                <label key={lado} className="flex items-center gap-1.5 text-sm text-ink-800">
                  <input
                    type="radio"
                    name="pd-ganador"
                    checked={porDefault === lado}
                    onChange={() => elegirDefault(lado)}
                    className="w-4 h-4 accent-azul-600"
                  />
                  {lado === "local" ? partido.local.nombre : partido.visitante.nombre}
                </label>
              ))}
              <label className="flex items-center gap-2 text-sm text-ink-700 basis-full">
                Marcador:
                <span className="w-20 flex-none">
                  <input
                    type="number" min={1} max={30} value={golesDefault || ""}
                    onChange={(e) => setGolesDefault(Number(e.target.value))}
                    aria-label="Goles del ganador por default"
                    className={`${inputCls} py-1.5`}
                  />
                </span>
                <span className="font-semibold">- 0</span>
              </label>
              <span className="text-xs text-ink-500 basis-full pl-0">
                Elegir goleadores es opcional: puedes asignar cada gol a un jugador o dejarlo sin
                jugador. Los goles sin jugador cuentan para el marcador y la tabla, pero no para el
                goleo. No se capturan tarjetas.
              </span>
            </div>
          )}
        </div>

        <section>
          <div className="flex items-center justify-between mb-1">
            <h4 className="text-sm font-bold text-ink-900 flex items-center gap-1.5"><Icono nombre="balon" /> Goles</h4>
            <button
              type="button"
              onClick={() => setGoles((g) => [...g, { jugadorId: "", equipoId: ganadorId ?? partido.local.id, cantidad: 1 }])}
              className="hidden sm:inline-flex items-center gap-1 text-xs font-bold text-azul-600 hover:text-azul-800"
            >
              <Icono nombre="mas" className="text-sm" /> Agregar goleador
            </button>
          </div>
          <p className="text-xs text-ink-500 mb-2">
            {porDefault
              ? `Goleadores del ganador (${ganadorId === partido.local.id ? partido.local.nombre : partido.visitante.nombre}), opcional. ` +
                (asignadosDefault > golesDefault
                  ? `Hay ${asignadosDefault} goles asignados y el marcador es ${golesDefault || 0}-0.`
                  : `${asignadosDefault} de ${golesDefault || 0} goles con jugador; ${Math.max(0, (golesDefault || 0) - asignadosDefault)} sin jugador.`)
              : "Un renglón por jugador que anotó, con cuántos goles metió. El marcador se suma solo."}
          </p>
          {goles.length > 0 && (
            <div className="hidden sm:grid grid-cols-[1fr_1.4fr_140px_32px] gap-2 mb-1 text-[11px] font-bold uppercase tracking-wider text-ink-400">
              <span>Equipo</span>
              <span>Jugador que anotó</span>
              <span>No. de goles</span>
              <span />
            </div>
          )}
          <div className="space-y-2">
            {goles.map((g, i) => (
              <div key={i}>
              <div className={`${filaCaptura} sm:grid-cols-[1fr_1.4fr_140px_32px]`}>
                <select
                  value={g.equipoId}
                  onChange={(e) => setGol(i, { equipoId: e.target.value })}
                  disabled={porDefault !== ""}
                  aria-label="Equipo del goleador"
                  className={`${inputCls} max-sm:bg-white max-sm:font-semibold disabled:opacity-60`}
                >
                  {(porDefault ? equipos.filter((eq) => eq.id === ganadorId) : equipos)
                    .map((eq) => <option key={eq.id} value={eq.id}>{eq.nombre}</option>)}
                </select>
                <select value={g.jugadorId} onChange={(e) => elegirJugador("gol", i, g.equipoId, e.target.value)} aria-label="Jugador que anotó" className={`${inputCls} max-sm:bg-white max-sm:order-3 max-sm:col-span-2`}>
                  <option value="">Elegir jugador…</option>
                  {opcionesJugador(g.equipoId)}
                  <option value={NUEVO}>＋ Agregar jugador nuevo…</option>
                </select>
                <Contador valor={g.cantidad} onCambio={(n) => setGol(i, { cantidad: n })} />
                <button type="button" onClick={() => { setNuevoPara(null); setGoles((prev) => prev.filter((_, idx) => idx !== i)); }} aria-label="Quitar goleador" className="text-red-500 hover:text-red-700 font-bold text-lg p-1 max-sm:order-2 max-sm:h-11">
                  <Icono nombre="cerrar" />
                </button>
              </div>
              {panelNuevo("gol", i)}
              </div>
            ))}
            {goles.length === 0 && (
              <p className="text-xs text-ink-400">
                {porDefault ? "Sin goleadores: todos los goles quedan sin jugador" : "Sin goles capturados (marcador 0-0)"}
              </p>
            )}
          </div>
          {/* Celular: un botón grande por equipo; el renglón ya sale con su equipo */}
          <BotonesEquipo
            etiqueta="Gol" icono={<Icono nombre="balon" />}
            equipos={ganadorId ? equipos.filter((e) => e.id === ganadorId) : equipos}
            onElegir={(equipoId) => setGoles((g) => [...g, { jugadorId: "", equipoId, cantidad: 1 }])}
          />
        </section>

        {conPenales && (
          <section className="rounded-xl border-2 border-azul-600/30 bg-azul-600/5 p-4">
            <h4 className="text-sm font-bold text-ink-900">Penales</h4>
            <p className="text-xs text-ink-600 mb-3">Empate en eliminatoria: captura los penales anotados por cada equipo para definir quién avanza. No cuentan para el goleo.</p>
            <div className="grid sm:grid-cols-2 gap-x-10 gap-y-3">
              {(["local", "visitante"] as const).map((lado) => (
                <label key={lado} className="flex items-center justify-between gap-3 text-sm font-semibold text-ink-800">
                  <span className="min-w-0 flex items-center gap-2">
                    <TeamBadge nombre={partido[lado].nombre} color={partido[lado].colorLocal} size={24} /> {partido[lado].nombre}
                  </span>
                  <input type="number" min={0} max={50} inputMode="numeric" value={penales[lado]}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setPenales((x) => ({ ...x, [lado]: Number(e.target.value) }))}
                    aria-label={`Penales de ${partido[lado].nombre}`}
                    className={`${inputCls} bg-white !w-20 flex-none text-center font-bold`} />
                </label>
              ))}
            </div>
          </section>
        )}

        {porDefault === "" && (
        <section>
          <div className="flex items-center justify-between mb-1">
            <h4 className="text-sm font-bold text-ink-900 flex items-center gap-1.5"><TarjetaIcono tipo="amarilla" /><TarjetaIcono tipo="roja" className="-ml-1" /> Tarjetas</h4>
            <button
              type="button"
              onClick={() => setTarjetas((c) => [...c, { jugadorId: "", equipoId: partido.local.id, tipo: "amarilla", minuto: 0 }])}
              className="hidden sm:inline-flex items-center gap-1 text-xs font-bold text-azul-600 hover:text-azul-800"
            >
              <Icono nombre="mas" className="text-sm" /> Agregar tarjeta
            </button>
          </div>
          <p className="text-xs text-ink-500 mb-2">Un renglón por cada tarjeta mostrada.</p>
          {tarjetas.length > 0 && (
            <div className="hidden sm:grid grid-cols-[1fr_1.4fr_120px_70px_32px] gap-2 mb-1 text-[11px] font-bold uppercase tracking-wider text-ink-400">
              <span>Equipo</span>
              <span>Jugador amonestado</span>
              <span>Tipo</span>
              <span>Minuto</span>
              <span />
            </div>
          )}
          <div className="space-y-2">
            {tarjetas.map((c, i) => (
              <div key={i}>
              <div className={`${filaCaptura} sm:grid-cols-[1fr_1.4fr_120px_70px_32px]`}>
                <select value={c.equipoId} onChange={(e) => setTarjeta(i, { equipoId: e.target.value })} aria-label="Equipo del amonestado" className={`${inputCls} max-sm:bg-white max-sm:font-semibold`}>
                  {equipos.map((eq) => <option key={eq.id} value={eq.id}>{eq.nombre}</option>)}
                </select>
                <select value={c.jugadorId} onChange={(e) => elegirJugador("tarjeta", i, c.equipoId, e.target.value)} aria-label="Jugador amonestado" className={`${inputCls} max-sm:bg-white max-sm:order-3 max-sm:col-span-2`}>
                  <option value="">Elegir jugador…</option>
                  {opcionesJugador(c.equipoId)}
                  <option value={NUEVO}>＋ Agregar jugador nuevo…</option>
                </select>
                <div className="relative max-sm:order-4">
                  <TarjetaIcono tipo={c.tipo} className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-base" />
                  <select value={c.tipo} onChange={(e) => setTarjeta(i, { tipo: e.target.value as "amarilla" | "roja" })} aria-label="Tipo de tarjeta" className={`${inputCls} max-sm:bg-white !pl-8 !pr-1`}>
                    <option value="amarilla">Amarilla</option>
                    <option value="roja">Roja</option>
                  </select>
                </div>
                <input
                  type="number" min={0} max={150} value={c.minuto} aria-label="Minuto de la tarjeta" placeholder="Min."
                  onChange={(e) => setTarjeta(i, { minuto: Number(e.target.value) })}
                  title="Minuto"
                  className={`${inputCls} max-sm:bg-white max-sm:order-5 max-sm:!px-1 max-sm:text-center`}
                />
                <button type="button" onClick={() => { setNuevoPara(null); setTarjetas((prev) => prev.filter((_, idx) => idx !== i)); }} aria-label="Quitar tarjeta" className="text-red-500 hover:text-red-700 font-bold text-lg p-1 max-sm:order-2 max-sm:h-11">
                  <Icono nombre="cerrar" />
                </button>
              </div>
              {panelNuevo("tarjeta", i)}
              </div>
            ))}
            {tarjetas.length === 0 && <p className="text-xs text-ink-400">Sin tarjetas</p>}
          </div>
          <BotonesEquipo
            etiqueta="Tarjeta" icono={<TarjetaIcono tipo="amarilla" />} equipos={equipos}
            onElegir={(equipoId) => setTarjetas((c) => [...c, { jugadorId: "", equipoId, tipo: "amarilla", minuto: 0 }])}
          />
        </section>
        )}

        <Field label="Observaciones" htmlFor="fi-obs">
          <textarea
            id="fi-obs" rows={3} value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            className={inputCls}
            placeholder="Incidencias del partido…"
          />
        </Field>

        <FormError error={state.error} />
        <p className="text-xs text-ink-500">
          Al guardar, el partido se marca como <strong>finalizado</strong> con marcador {marcador.local}-{marcador.visitante}.
          {partido.ronda && penalesOk && marcador.local + marcador.visitante + penales.local + penales.visitante > 0 && (
            <> {partido.ronda === "final" ? "Campeón" : partido.ronda === "tercer_lugar" ? "Tercer lugar" : "Avanza"}: <strong>
              {(conPenales ? penales.local > penales.visitante : marcador.local > marcador.visitante) ? partido.local.nombre : partido.visitante.nombre}
            </strong>.</>
          )}
        </p>
        {/* En celular los botones quedan fijos abajo, siempre a la mano */}
        <div className="flex justify-end items-center gap-2 max-sm:sticky max-sm:-bottom-4 max-sm:z-10 max-sm:-mx-4 max-sm:-mb-4 max-sm:px-4 max-sm:py-3 max-sm:bg-white max-sm:border-t max-sm:border-ink-200">
          <button type="button" onClick={onClose} className="rounded-xl border border-ink-200 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50">
            Cancelar
          </button>
          {filasValidas && penalesOk
            ? <SubmitButton className="max-sm:flex-1">Guardar ficha</SubmitButton>
            : <span className="text-xs text-amber-700 self-center max-sm:flex-1">
                {filasValidas ? "Captura los penales: no pueden quedar empatados"
                  : porDefault
                  ? asignadosDefault > golesDefault
                    ? "Hay más goles asignados que el marcador por default"
                    : golesDefault >= 1 ? "Elige el jugador de cada renglón de goleador o quítalo" : "Escribe el marcador por default (mínimo 1-0)"
                  : "Completa el jugador de cada fila"}
              </span>}
        </div>
      </form>
    </Modal>
  );
}

/** Renglón de captura: en celular es una tarjeta (equipo, jugador y datos en renglones). */
const filaCaptura =
  "grid gap-2 items-center max-sm:grid-cols-[1fr_64px] max-sm:rounded-xl max-sm:border max-sm:border-ink-200 max-sm:bg-ink-50 max-sm:p-2.5";

/** Goles de un jugador con botones − y +. */
function Contador({ valor, onCambio }: { valor: number; onCambio: (n: number) => void }) {
  const btn = "w-11 sm:w-9 h-11 sm:h-10 shrink-0 rounded-xl border border-ink-200 bg-white text-lg font-bold text-ink-700 hover:border-azul-600 disabled:opacity-40";
  return (
    <div className="flex items-center gap-1.5 sm:gap-1 max-sm:order-4 max-sm:col-span-2">
      <span className="sm:hidden flex-1 text-sm font-semibold text-ink-600">Goles</span>
      <button type="button" className={btn} aria-label="Un gol menos" disabled={valor <= 1} onClick={() => onCambio(Math.max(1, valor - 1))}>−</button>
      <input
        type="number" min={1} max={30} value={valor || ""} aria-label="Número de goles"
        onChange={(e) => onCambio(Number(e.target.value))}
        className={`${inputCls} !w-14 sm:!w-full !px-1 text-center font-bold max-sm:bg-white`}
      />
      <button type="button" className={btn} aria-label="Un gol más" disabled={valor >= 30} onClick={() => onCambio(Math.min(30, valor + 1))}>+</button>
    </div>
  );
}

/** Solo celular: agregar un gol o tarjeta tocando el equipo. */
function BotonesEquipo({ etiqueta, icono, equipos, onElegir }: {
  etiqueta: string; icono: ReactNode; equipos: EquipoMini[]; onElegir: (equipoId: string) => void;
}) {
  return (
    <div className={`sm:hidden grid gap-2 mt-3 ${equipos.length > 1 ? "grid-cols-2" : ""}`}>
      {equipos.map((e) => (
        <button key={e.id} type="button" onClick={() => onElegir(e.id)}
          className="min-h-12 rounded-xl border-2 border-dashed border-azul-400 bg-azul-600/5 px-3 py-2 text-sm font-bold text-azul-700 leading-tight">
          <span className="inline-flex items-center gap-1.5"><Icono nombre="mas" /> {etiqueta} {icono}</span>
          <span className="block text-xs font-semibold text-ink-600 truncate">{e.nombre}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Alta rápida de un jugador desde la ficha: nombre y, si se
 * saben, apellido, número y posición. No es un <form> porque vive dentro del form de la ficha.
 */
function NuevoJugadorFicha({ partidoId, equipo, onCreado, onCancelar }: {
  partidoId: string; equipo: EquipoMini; onCreado: (j: JugadorOpcion) => void; onCancelar: () => void;
}) {
  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  const [numero, setNumero] = useState("");
  const [posicion, setPosicion] = useState("");
  const listo = nombre.trim() !== "";
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const guardar = () => {
    setError(null);
    startTransition(async () => {
      const r = await crearJugadorDesdeFicha({ partidoId, equipoId: equipo.id, nombre, apellidoPaterno: apellido, numero, posicion });
      if (r.error || !r.jugador) setError(r.error ?? "No se pudo agregar el jugador");
      else onCreado(r.jugador);
    });
  };

  return (
    <div className="mt-2 rounded-xl border border-azul-200 bg-azul-50/60 p-3 space-y-2">
      <p className="text-xs font-bold text-ink-800">Nuevo jugador de {equipo.nombre}</p>
      <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_80px_140px] gap-2">
        <input
          autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre *"
          aria-label="Nombre del jugador nuevo" className={inputCls}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (listo) guardar(); } }}
        />
        <input
          value={apellido} onChange={(e) => setApellido(e.target.value)} placeholder="Apellido"
          aria-label="Apellido del jugador nuevo" className={inputCls}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (listo) guardar(); } }}
        />
        <input
          value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="Núm." inputMode="numeric"
          aria-label="Número del jugador nuevo" className={inputCls}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (listo) guardar(); } }}
        />
        <select value={posicion} onChange={(e) => setPosicion(e.target.value)} aria-label="Posición del jugador nuevo" className={inputCls}>
          <option value="">Posición</option>
          {POSICIONES.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </div>
      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancelar} className="rounded-lg border border-ink-200 bg-white px-3 py-1.5 text-xs font-semibold text-ink-700 hover:bg-ink-50">
          Cancelar
        </button>
        <button
          type="button" onClick={guardar} disabled={pending || !listo}
          className="rounded-lg bg-azul-600 hover:bg-azul-700 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
        >
          {pending ? "Agregando…" : "Agregar y elegir"}
        </button>
      </div>
      <p className="text-[11px] text-ink-500">Sus demás datos se completan después en Jugadores.</p>
    </div>
  );
}
