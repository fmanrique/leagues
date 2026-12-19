"use client";
import { Icono } from "@/components/Icono";
import { BarraFiltros, FiltroSelect, FiltroTorneo, FiltroVista } from "@/components/admin/Filtros";
import { useState, useMemo, useActionState, useEffect } from "react";
import {
  PageHeader, SubmitButton, Modal, Field, inputCls, FormError, EmptyState, Badge, TeamBadge, ConfirmDeleteModal,
  usePagination, Pagination,
} from "@/components/admin/ui";
import { fmtFechaCorta , plural} from "@/lib/format";
import { ESTADO_PARTIDO, estadoInfo } from "@/lib/labels";
import { etiquetaDeJornada, etiquetaJornada, marcadorPenales, nombreRonda } from "@/lib/eliminatoria";
import { deletePartido, updatePartido, type ActionState } from "./actions";
import AgregarPartidoModal from "./AgregarPartidoModal";

interface EquipoMini { id: string; nombre: string; colorLocal: string }
export interface PartidoRow {
  id: string; jornada: number; fecha: string; hora: string;
  estado: "programado" | "en_curso" | "finalizado" | "suspendido" | "cancelado";
  fichaCompletada: boolean;
  golesLocal: number | null; golesVisitante: number | null;
  canchaId: string; canchaNombre: string;
  arbitroId: string; arbitroNombre: string;
  videoUrl: string | null;
  /** Grupo del partido (fase de grupos) */
  grupo: string | null;
  /** Eliminatoria: ronda y penales */
  ronda: string | null; penalesLocal: number | null; penalesVisitante: number | null;
  /** Agregado a mano por la liga */
  manual: boolean;
  local: EquipoMini; visitante: EquipoMini;
}
export interface Opcion { id: string; nombre: string }
export interface EquipoTorneo {
  id: string; nombre: string; horarioFijo: string | null; grupo: string | null; retirado: boolean;
}

export default function CalendarioClient({ torneos, torneoActivo, partidos, equiposTorneo, canchas, arbitros, canEdit, puedeAgregar, sinIniciar, equipoUsuario = null, arbitroUsuario = null }: {
  /** Capitán: puede descargar la cédula de los partidos de su equipo */
  equipoUsuario?: string | null;
  /** Árbitro: sus partidos se muestran primero y puede descargar su cédula */
  arbitroUsuario?: string | null;
  torneos: { id: string; nombre: string }[];
  torneoActivo: string | null;
  partidos: PartidoRow[];
  equiposTorneo: EquipoTorneo[];
  canchas: Opcion[];
  arbitros: Opcion[];
  canEdit: boolean;
  /** La liga puede agregar partidos a mano (torneo abierto y sin eliminatoria) */
  puedeAgregar: boolean;
  /** Torneo sin iniciar: su primer partido lo pone en curso */
  sinIniciar: boolean;
}) {
  const esMio = (p: PartidoRow) =>
    (equipoUsuario != null && (p.local.id === equipoUsuario || p.visitante.id === equipoUsuario)) ||
    (arbitroUsuario != null && p.arbitroId === arbitroUsuario);
  const hayMios = partidos.some(esMio);
  // Capitán y árbitro abren en sus partidos; pueden cambiar a todos
  const [soloMios, setSoloMios] = useState(hayMios);
  const jornadas = useMemo(() => [...new Set(partidos.map((p) => p.jornada))].sort((a, b) => a - b), [partidos]);
  // Jornada inicial: la vigente (primera con partidos sin finalizar), no la J1
  const jornadaVigente = useMemo(() => {
    const pendiente = [...partidos]
      .sort((a, b) => a.jornada - b.jornada)
      .find((p) => p.estado === "programado" || p.estado === "en_curso" || p.estado === "suspendido");
    return pendiente?.jornada ?? jornadas[jornadas.length - 1];
  }, [partidos, jornadas]);
  const [jornadaSel, setJornada] = useState<number | "todas">(jornadaVigente ?? "todas");
  // Si la jornada elegida ya no existe (se eliminó su único partido), la vigente
  const jornada = jornadaSel === "todas" || jornadas.includes(jornadaSel) ? jornadaSel : jornadaVigente ?? "todas";
  const [equipoFiltro, setEquipoFiltro] = useState("");
  const equiposFiltro = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of partidos) { m.set(p.local.id, p.local.nombre); m.set(p.visitante.id, p.visitante.nombre); }
    return [...m].sort((a, b) => a[1].localeCompare(b[1], "es")).map(([value, label]) => ({ value, label }));
  }, [partidos]);
  const [editTarget, setEditTarget] = useState<PartidoRow | null>(null);
  const [borrarTarget, setBorrarTarget] = useState<PartidoRow | null>(null);
  const [agregar, setAgregar] = useState(false);
  const agregable = puedeAgregar && equiposTorneo.filter((e) => !e.retirado).length >= 2;

  // Mis partidos: primero los que faltan (el más próximo arriba) y luego los resultados
  const cerrado = (p: PartidoRow) => p.estado === "finalizado" || p.estado === "cancelado";
  const crono = (p: PartidoRow) => `${p.fecha} ${p.hora}`;
  const visibles = soloMios
    ? [
        ...partidos.filter((p) => esMio(p) && !cerrado(p)).sort((a, b) => crono(a).localeCompare(crono(b))),
        ...partidos.filter((p) => esMio(p) && cerrado(p)).sort((a, b) => crono(b).localeCompare(crono(a))),
      ]
    : partidos.filter((p) => (jornada === "todas" || p.jornada === jornada)
        && (!equipoFiltro || p.local.id === equipoFiltro || p.visitante.id === equipoFiltro));
  const pag = usePagination(visibles);

  return (
    <div>
      <PageHeader title="Calendario" subtitle={`${plural(partidos.length, "partido")} en el torneo`} wrap>
        {agregable && (
          <button type="button" onClick={() => setAgregar(true)}
            className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-azul-600 hover:bg-azul-700 px-4 py-2.5 text-sm font-bold text-white transition">
            <Icono nombre="mas" /> Agregar partido
          </button>
        )}
      </PageHeader>

      <BarraFiltros onLimpiar={equipoFiltro && !soloMios ? () => { setEquipoFiltro(""); pag.setPage(1); } : null}>
        <FiltroTorneo torneos={torneos} valor={torneoActivo ?? ""} />
        {hayMios && partidos.length > 0 && (
          <FiltroVista valor={soloMios} onCambiar={(v) => { setSoloMios(v); pag.setPage(1); }}
            opciones={[{ value: true, label: equipoUsuario ? "Mi equipo" : "Mis partidos" }, { value: false, label: "Todos" }]} />
        )}
        {!soloMios && partidos.length > 0 && (
          <>
            <FiltroSelect etiqueta="Jornada" ancho="sm" valor={String(jornada)} activo={false}
              onCambiar={(v) => { setJornada(v === "todas" ? "todas" : Number(v)); pag.setPage(1); }}
              opciones={[{ value: "todas", label: "Todas" }, ...jornadas.map((j) => ({ value: String(j), label: etiquetaDeJornada(partidos, j, true) }))]} />
            <FiltroSelect etiqueta="Equipo" todos="Todos los equipos" valor={equipoFiltro}
              onCambiar={(v) => { setEquipoFiltro(v); pag.setPage(1); }} opciones={equiposFiltro} />
          </>
        )}
      </BarraFiltros>

      {partidos.length === 0 ? (
        <div className="bg-white rounded-xl border border-ink-200 shadow-sm">
          <EmptyState icon="calendario" text={agregable
            ? "Este torneo aún no tiene partidos. Genera el calendario desde Torneos o agrégalos a mano con “Agregar partido”."
            : "Este torneo aún no tiene partidos programados"} />
        </div>
      ) : (
        <>

          <div className="grid md:grid-cols-2 gap-3">
            {pag.slice.map((p) => {
              const info = estadoInfo(ESTADO_PARTIDO, p.estado);
              return (
                <article key={p.id} className="bg-white rounded-xl border border-ink-200 shadow-sm p-4">
                  <div className="flex items-start justify-between gap-2 text-xs text-ink-500 mb-3">
                    <span>
                      {p.grupo && <strong className="text-ink-700">Grupo {p.grupo} · </strong>}
                      {p.ronda ? <strong className="text-ink-700">{etiquetaJornada(p)}</strong> : etiquetaJornada(p)} · {fmtFechaCorta(p.fecha)} · {p.hora} · {p.canchaNombre}
                      {canEdit && p.manual && <span className="text-ink-400"> · Agregado a mano</span>}
                    </span>
                    <Badge tone={info.tone}>{info.label}</Badge>
                  </div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="flex items-center gap-2 min-w-0 flex-1">
                      <TeamBadge nombre={p.local.nombre} color={p.local.colorLocal} />
                      <span className="text-sm font-semibold text-ink-900 leading-tight line-clamp-2 break-words">{p.local.nombre}</span>
                    </span>
                    {p.estado === "finalizado" ? (
                      <span className="font-bold text-ink-900 whitespace-nowrap text-center">
                        {p.golesLocal} - {p.golesVisitante}
                        {marcadorPenales(p) && <span className="block text-[11px] font-semibold text-ink-500">Pen. {marcadorPenales(p)}</span>}
                      </span>
                    ) : (
                      <span className="text-ink-400 text-sm">vs</span>
                    )}
                    <span className="flex items-center gap-2 min-w-0 flex-1 justify-end">
                      <span className="text-sm font-semibold text-ink-900 leading-tight line-clamp-2 break-words text-right">{p.visitante.nombre}</span>
                      <TeamBadge nombre={p.visitante.nombre} color={p.visitante.colorLocal} />
                    </span>
                  </div>
                  <div className="flex items-center gap-3 pt-3 border-t border-ink-100 text-xs text-ink-500">
                    <span className="flex items-center gap-1.5 min-w-0 flex-1">
                      {!p.arbitroId && (p.estado === "programado" || p.estado === "suspendido") ? (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700 whitespace-nowrap"
                          title="Ningún árbitro quedó libre en este horario al generar el rol; asígnale uno con Editar"
                        >
                          <Icono nombre="alerta" /> Sin árbitro
                        </span>
                      ) : (
                        <span className="truncate">Árbitro: {p.arbitroNombre}</span>
                      )}
                      {p.videoUrl ? <span className="whitespace-nowrap">· <Icono nombre="video" /> video manual</span> : null}
                    </span>
                    {(p.estado !== "cancelado" && (canEdit || esMio(p)) || canEdit) && (
                      <span className="flex items-center gap-2 shrink-0">
                        {p.estado !== "cancelado" && (canEdit || esMio(p)) && (
                          <a href={`/api/cedula/${p.id}`} target="_blank" rel="noopener" title="Cédula arbitral en PDF"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-3 py-1.5 text-xs font-bold text-ink-700 hover:border-azul-400 hover:text-azul-700 whitespace-nowrap transition">
                            <Icono nombre="imprimir" /> Cédula
                          </a>
                        )}
                        {canEdit && (
                          <button onClick={() => setEditTarget(p)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-azul-200 bg-azul-50 px-3 py-1.5 text-xs font-bold text-azul-700 hover:bg-azul-100 whitespace-nowrap transition">
                            <Icono nombre="lapiz" /> Editar
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          <Pagination page={pag.page} totalPages={pag.totalPages} total={pag.total} onPage={pag.setPage} pageSize={pag.pageSize} onPageSize={pag.setPageSize} />
        </>
      )}

      {editTarget && (
        <EditPartidoModal
          partido={editTarget}
          todos={partidos}
          equiposTorneo={equiposTorneo}
          canchas={canchas}
          arbitros={arbitros}
          onClose={() => setEditTarget(null)}
          onEliminar={() => { setBorrarTarget(editTarget); setEditTarget(null); }}
        />
      )}
      {agregar && torneoActivo && (
        <AgregarPartidoModal
          torneoId={torneoActivo}
          partidos={partidos}
          equipos={equiposTorneo.filter((e) => !e.retirado)}
          canchas={canchas}
          arbitros={arbitros}
          jornadaInicial={jornada === "todas" ? jornadaVigente ?? 1 : jornada}
          sinIniciar={sinIniciar}
          onClose={() => setAgregar(false)}
          onAgregado={(j) => { setAgregar(false); setSoloMios(false); setJornada(j); pag.setPage(1); }}
        />
      )}
      {borrarTarget && (
        <ConfirmDeleteModal open onClose={() => setBorrarTarget(null)} title="Eliminar partido"
          action={deletePartido} itemId={borrarTarget.id}>
          <p className="text-sm text-ink-700 mb-5">
            ¿Eliminar <strong>{borrarTarget.local.nombre} vs {borrarTarget.visitante.nombre}</strong> ({etiquetaJornada(borrarTarget)},
            {" "}{fmtFechaCorta(borrarTarget.fecha)} · {borrarTarget.hora})? Se quita del calendario y no se puede deshacer.
          </p>
        </ConfirmDeleteModal>
      )}
    </div>
  );
}

function EditPartidoModal({ partido, todos, equiposTorneo, canchas, arbitros, onClose, onEliminar }: {
  partido: PartidoRow; todos: PartidoRow[]; equiposTorneo: EquipoTorneo[];
  canchas: Opcion[]; arbitros: Opcion[]; onClose: () => void; onEliminar: () => void;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(updatePartido, {});
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);

  // Con ficha/goles capturados los equipos ya no se cambian (la tabla dependería de ellos)
  const puedeCambiarEquipos = partido.estado !== "finalizado" && !partido.fichaCompletada && !partido.ronda;
  const [localId, setLocalId] = useState(partido.local.id);
  const [visitanteId, setVisitanteId] = useState(partido.visitante.id);

  // Otros cruces del mismo par en el torneo (cualquier localía, sin cancelados)
  const cruces = useMemo(() => todos.filter((q) =>
    q.id !== partido.id && q.estado !== "cancelado" &&
    ((q.local.id === localId && q.visitante.id === visitanteId) ||
      (q.local.id === visitanteId && q.visitante.id === localId))
  ), [todos, partido.id, localId, visitanteId]);

  // Equipos con horario fijo pagado: aviso al reprogramar la hora
  const conHorarioFijo = useMemo(() => equiposTorneo.filter(
    (e) => e.horarioFijo && (e.id === localId || e.id === visitanteId)
  ), [equiposTorneo, localId, visitanteId]);

  return (
    <Modal open onClose={onClose} title={`${partido.local.nombre} vs ${partido.visitante.nombre}`}>
      <form action={formAction} className="space-y-4">
        <input type="hidden" name="id" value={partido.id} />
        <div className="grid grid-cols-2 gap-4">
          {puedeCambiarEquipos ? (
            <>
              <Field label="Local" htmlFor="pa-local">
                <select id="pa-local" name="equipoLocalId" value={localId} onChange={(e) => setLocalId(e.target.value)} className={inputCls}>
                  {equiposTorneo.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
                </select>
              </Field>
              <Field label="Visitante" htmlFor="pa-visitante">
                <select id="pa-visitante" name="equipoVisitanteId" value={visitanteId} onChange={(e) => setVisitanteId(e.target.value)} className={inputCls}>
                  {equiposTorneo.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
                </select>
              </Field>
              {localId === visitanteId ? (
                <p className="col-span-2 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  Un equipo no puede jugar contra sí mismo.
                </p>
              ) : cruces.length > 0 && (
                <p className="col-span-2 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  <Icono nombre="alerta" className="mr-1" />Estos equipos ya tienen {plural(cruces.length, "cruce")} en el torneo
                  {" "}({cruces.map(etiquetaJornada).join(", ")}). Puedes guardar de todas formas.
                </p>
              )}
            </>
          ) : (
            <>
              <input type="hidden" name="equipoLocalId" value={partido.local.id} />
              <input type="hidden" name="equipoVisitanteId" value={partido.visitante.id} />
            </>
          )}
          {partido.ronda ? (
            <div className="text-sm text-ink-600 col-span-2 rounded-xl border border-ink-200 bg-ink-50 px-3.5 py-2.5">
              <input type="hidden" name="jornada" value={partido.jornada} />
              <strong className="text-ink-900">{nombreRonda(partido.ronda)}</strong>: los equipos salen de la llave. Para cambiarlos, ve a Torneos y usa “Cambiar cruces”.
            </div>
          ) : (
            <Field label="Jornada" htmlFor="pa-jornada">
              <input id="pa-jornada" name="jornada" type="number" min={1} max={999} required defaultValue={partido.jornada} className={inputCls} />
            </Field>
          )}
          <Field label="Fecha" htmlFor="pa-fecha">
            <input id="pa-fecha" name="fecha" type="date" required defaultValue={partido.fecha} className={inputCls} />
          </Field>
          <Field label="Hora" htmlFor="pa-hora">
            <input id="pa-hora" name="hora" type="time" required defaultValue={partido.hora} className={inputCls} />
          </Field>
          {conHorarioFijo.length > 0 && (
            <p className="col-span-2 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              <Icono nombre="alerta" className="mr-1" />{conHorarioFijo.map((e) => `${e.nombre} tiene horario fijo pagado a las ${e.horarioFijo}`).join("; ")}.
              Tómalo en cuenta al mover la hora.
            </p>
          )}
          <Field label="Cancha" htmlFor="pa-cancha">
            <select id="pa-cancha" name="canchaId" defaultValue={partido.canchaId} className={inputCls}>
              <option value="">Por definir</option>
              {canchas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </Field>
          <Field label="Árbitro" htmlFor="pa-arbitro">
            <select id="pa-arbitro" name="arbitroId" defaultValue={partido.arbitroId} className={inputCls}>
              <option value="">Por definir</option>
              {arbitros.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
            </select>
          </Field>
          {partido.estado === "finalizado" ? (
            <Field label="Estado" htmlFor="pa-estado" className="col-span-2">
              <input type="hidden" name="estado" value="finalizado" />
              <p id="pa-estado" className="text-sm text-ink-600 rounded-xl border border-ink-200 bg-ink-50 px-3.5 py-2.5">
                Finalizado — el marcador se corrige desde la Ficha Arbitral
              </p>
            </Field>
          ) : (
            <Field label="Estado" htmlFor="pa-estado" className="col-span-2">
              <select id="pa-estado" name="estado" defaultValue={partido.estado} className={inputCls}>
                <option value="programado">{ESTADO_PARTIDO.programado.label}</option>
                <option value="en_curso">{ESTADO_PARTIDO.en_curso.label}</option>
                <option value="suspendido">{ESTADO_PARTIDO.suspendido.label}</option>
                {!partido.ronda && <option value="cancelado">{ESTADO_PARTIDO.cancelado.label}</option>}
              </select>
              <p className="text-xs text-ink-400 mt-1.5">
                &ldquo;En vivo&rdquo; es manual e informativo: el partido se finaliza capturando
                su Ficha Arbitral.
              </p>
            </Field>
          )}
          <Field label="URL del video (opcional)" htmlFor="pa-video" className="col-span-2">
            <input
              id="pa-video"
              name="videoUrl"
              type="url"
              placeholder="https://de-sports.com.mx/leagues/…/video/…"
              defaultValue={partido.videoUrl ?? ""}
              className={inputCls}
            />
            <p className="text-xs text-ink-400 mt-1.5">
              Déjala vacía para enlazarlo automáticamente con el horario de cámaras de DE-SPORTS
              (día, cancha y hora del partido).
            </p>
          </Field>
        </div>
        <FormError error={state.error} />
        <div className="flex justify-end gap-2">
          {partido.manual && !partido.fichaCompletada && !["finalizado", "en_curso"].includes(partido.estado) && (
            <button type="button" onClick={onEliminar} className="mr-auto inline-flex items-center gap-1.5 rounded-xl px-2 py-2.5 text-sm font-semibold text-red-600 hover:text-red-800">
              <Icono nombre="papelera" /> Eliminar
            </button>
          )}
          <button type="button" onClick={onClose} className="rounded-xl border border-ink-200 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50">
            Cancelar
          </button>
          <SubmitButton>Guardar</SubmitButton>
        </div>
      </form>
    </Modal>
  );
}
