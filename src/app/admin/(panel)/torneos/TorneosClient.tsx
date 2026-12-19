"use client";
import { Icono } from "@/components/Icono";
import { useState, useActionState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  PageHeader, SubmitButton, Modal,
  FormError, EmptyState, Badge, usePagination, Pagination,
} from "@/components/admin/ui";
import ReabrirTorneo from "@/components/admin/ReabrirTorneo";
import FinalizarTorneo from "@/components/admin/FinalizarTorneo";
import { Icon, IconNuevo } from "@/components/admin/icons";
import { fmtFechaMedia, fmtMXN , plural} from "@/lib/format";
import { esDirecta } from "@/lib/eliminatoria";
import { ESTADO_TORNEO, TIPO_FUTBOL, estadoInfo } from "@/lib/labels";
import {

  deleteTorneo, generarCalendarioTorneo, type ActionState,
} from "./actions";

const BTN_BASE = "inline-flex items-center justify-center gap-1.5 rounded-lg border-2 border-transparent px-3 py-2 text-sm font-bold whitespace-nowrap transition-colors";
const BTN_PRINCIPAL = `${BTN_BASE} bg-azul-600 text-white hover:bg-azul-800`;
const BTN_SECUNDARIO = `${BTN_BASE} !border-azul-600 text-azul-600 hover:bg-azul-600 hover:text-white`;
const BTN_SUAVE = `${BTN_BASE} bg-ink-100 text-ink-700 hover:bg-ink-200`;
const BTN_PELIGRO = `${BTN_BASE} bg-red-50 text-red-600 hover:bg-red-100`;

export interface TorneoRow {
  id: string; nombre: string;
  rama: "varonil" | "femenil" | "mixto";
  categoriaAnioMin: number | null; categoriaAnioMax: number | null; categoriaLibre: boolean;
  tipoFutbol: string; formato: string; partidosPorEquipo: number | null; fechaInicio: string;
  diasJuego: string[]; horarios: string[];
  horariosPorCancha: Record<string, Record<string, string[]>> | null;
  duracionPartido: number; descansoEntrePartidos: number;
  costoInscripcion: string; costoArbitraje: string;
  /** Sitio público: solo jornadas terminadas y la actual */
  ocultarJornadasFuturas: boolean;
  estado: "configuracion" | "inscripciones" | "en_curso" | "finalizado" | "cancelado";
  equipoIds: string[]; canchaIds: string[]; arbitroIds: string[];
  partidos: number;
  /** Partidos sin ficha capturada (no cancelados): impiden finalizar */
  fichasPendientes: number;
  /** Fase de grupos: equipoId → letra (vacío = sin grupos) */
  grupos: Record<string, string>;
  /** Partidos con resultado o en curso: los grupos ya no se cambian */
  conResultados: number;
  /** Partidos programados que no coinciden con los grupos actuales: hay que regenerar */
  gruposDesfasados: boolean;
  /** Ya se armó su eliminatoria */
  conEliminatoria: boolean;
}
export interface Opcion {
  id: string; nombre: string; colorLocal?: string;
  horarioFijo?: string | null; horarioFijoMonto?: string | null;
}
const numGruposDe = (tr: TorneoRow) => new Set(Object.values(tr.grupos)).size;

export default function TorneosClient({ torneos, equipos, canEdit, esSuper = false }: {
  torneos: TorneoRow[];
  /** Para avisar al generar de equipos con horario fijo sin hora */
  equipos: Opcion[];
  canEdit: boolean;
  esSuper?: boolean;
}) {
  const [confirmDelete, setConfirmDelete] = useState<TorneoRow | null>(null);
  const [genTarget, setGenTarget] = useState<TorneoRow | null>(null);
  const pag = usePagination(torneos);

  return (
    <div>
      <PageHeader title="Torneos" subtitle={plural(torneos.length, "torneo")}>
        {canEdit && (
          <Link href="/admin/torneos/nuevo"
            className="inline-flex items-center gap-2 whitespace-nowrap flex-shrink-0 rounded-xl bg-azul-600 hover:bg-azul-700 px-4 py-2.5 text-sm font-bold text-white transition">
            <IconNuevo name="torneos" /> Nuevo torneo
          </Link>
        )}
      </PageHeader>

      {torneos.length === 0 ? (
        <div className="bg-white rounded-xl border border-ink-200 shadow-sm">
          <EmptyState icon="torneos" text="Aún no hay torneos" />
        </div>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {pag.slice.map((tr) => {
            const info = estadoInfo(ESTADO_TORNEO, tr.estado);
            return (
              <article key={tr.id} className="bg-white rounded-xl border border-ink-200 shadow-sm p-5 flex flex-col gap-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="brand-title text-lg text-ink-900">{tr.nombre}</h3>
                    {/* Formato: liga (todos contra todos) o fase de grupos */}
                    <span className={`mt-1 inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                      numGruposDe(tr) >= 2 || esDirecta(tr) ? "bg-azul-600/10 text-azul-700" : "bg-ink-100 text-ink-600"}`}>
                      {esDirecta(tr) ? "Eliminación directa" : numGruposDe(tr) >= 2 ? `Fase de grupos · ${numGruposDe(tr)} grupos` : "Liga · todos contra todos"}
                    </span>
                    <p className="text-xs text-ink-500 mt-0.5">
                      {TIPO_FUTBOL[tr.tipoFutbol] ?? tr.tipoFutbol} · {esDirecta(tr) ? "Partido único" : tr.partidosPorEquipo
                        ? plural(tr.partidosPorEquipo, "fecha") + " por equipo"
                        : tr.formato === "ida" ? "Solo ida" : "Ida y vuelta"} · desde {fmtFechaMedia(tr.fechaInicio)}
                    </p>
                  </div>
                  <Badge tone={info.tone}>{info.label}</Badge>
                </div>
                {tr.ocultarJornadasFuturas && tr.estado === "en_curso" && (
                  <p className="text-xs text-ink-500 -mt-2">
                    En el sitio público solo se ven las jornadas terminadas y la actual
                  </p>
                )}

                <dl className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-ink-50 rounded-lg py-2">
                    <dt className="text-[11px] text-ink-500">Equipos</dt>
                    <dd className="font-bold text-ink-900">
                      {tr.equipoIds.length}
                    </dd>
                  </div>
                  <div className="bg-ink-50 rounded-lg py-2">
                    <dt className="text-[11px] text-ink-500">Partidos</dt>
                    <dd className="font-bold text-ink-900">{tr.partidos}</dd>
                  </div>
                  <div className="bg-ink-50 rounded-lg py-2">
                    <dt className="text-[11px] text-ink-500">Inscripción</dt>
                    <dd className="font-bold text-ink-900">{fmtMXN(tr.costoInscripcion)}</dd>
                  </div>
                </dl>

                {canEdit && tr.gruposDesfasados && !["finalizado", "cancelado"].includes(tr.estado) && (
                  <p className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    <Icono nombre="alerta" className="mr-1" />
                    Los grupos cambiaron después de generar el calendario: vuelve a generarlo para
                    que cada grupo juegue entre sí.
                  </p>
                )}

                {canEdit && (
                  ["finalizado", "cancelado"].includes(tr.estado) && !esSuper ? (
                    <div className="pt-3 border-t border-ink-100 flex flex-wrap items-center gap-3">
                      <p className="flex-1 min-w-48 text-xs text-ink-400">
                        Torneo {tr.estado === "finalizado" ? "finalizado" : "cancelado"}: es parte del
                        historial. Para modificarlo, reábrelo.
                      </p>
                      <ReabrirTorneo id={tr.id} nombre={tr.nombre} className={BTN_SECUNDARIO} />
                    </div>
                  ) : (
                    <div className="pt-3 border-t border-ink-100 space-y-2">
                      {/* Acciones principales */}
                      {!["finalizado", "cancelado"].includes(tr.estado) && (
                        <div className="flex gap-2">
                          {esDirecta(tr) ? (
                            <Link href={`/admin/torneos/${tr.id}/eliminatoria`} className={`${BTN_PRINCIPAL} flex-1`}>
                              <Icono nombre="trofeo" /> {tr.conEliminatoria ? "Ver llave" : "Armar llave"}
                            </Link>
                          ) : (
                            <button onClick={() => setGenTarget(tr)} className={`${BTN_PRINCIPAL} flex-1`}>
                              <Icon name="calendario" className="w-4 h-4" /> Generar calendario
                            </button>
                          )}
                          {tr.estado === "en_curso" && (!esDirecta(tr) || tr.conEliminatoria) && (
                            <FinalizarTorneo id={tr.id} nombre={tr.nombre} pendientes={tr.fichasPendientes}
                              sinEliminatoria={numGruposDe(tr) >= 2 && !tr.conEliminatoria} compacto className={BTN_SECUNDARIO} />
                          )}
                        </div>
                      )}
                      {numGruposDe(tr) >= 2 && tr.partidos > 0 && (tr.estado === "en_curso" || tr.conEliminatoria) && (
                        <Link href={`/admin/torneos/${tr.id}/eliminatoria`} className={`${BTN_SECUNDARIO} w-full`}>
                          <Icono nombre="trofeo" /> {tr.conEliminatoria ? "Ver eliminatoria" : "Eliminatoria"}
                        </Link>
                      )}
                      {/* Administración del torneo */}
                      <div className="flex gap-2">
                        {tr.partidos > 0 && !esDirecta(tr) && !["finalizado", "cancelado"].includes(tr.estado) && (
                          <Link href={`/admin/torneos/${tr.id}/ajuste`} className={`${BTN_SUAVE} flex-1`}>
                            <Icono nombre="ajustes" /> Ajustes
                          </Link>
                        )}
                        <Link href={`/admin/torneos/${tr.id}/editar`} className={`${BTN_SUAVE} flex-1`}>
                          <Icono nombre="lapiz" /> Editar
                        </Link>
                        <button onClick={() => setConfirmDelete(tr)} className={`${BTN_PELIGRO} flex-1`}>
                          <Icono nombre="papelera" /> Eliminar
                        </button>
                      </div>
                    </div>
                  )
                )}
              </article>
            );
          })}
        </div>
      )}
      <Pagination page={pag.page} totalPages={pag.totalPages} total={pag.total} onPage={pag.setPage} pageSize={pag.pageSize} onPageSize={pag.setPageSize} />

      {genTarget && <GenerarModal torneo={genTarget} equipos={equipos} onClose={() => setGenTarget(null)} />}

      {confirmDelete && (
        <Modal open onClose={() => setConfirmDelete(null)} title="Eliminar torneo">
          <p className="text-sm text-ink-700 mb-1">¿Eliminar <strong>{confirmDelete.nombre}</strong>?</p>
          <p className="text-sm text-red-600 mb-5">
            Se eliminarán sus {confirmDelete.partidos} partidos, fichas, pagos y reclamos asociados. No se puede deshacer.
          </p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setConfirmDelete(null)} className="rounded-xl border border-ink-200 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50">
              Cancelar
            </button>
            <form action={deleteTorneo} onSubmit={() => setConfirmDelete(null)}>
              <input type="hidden" name="id" value={confirmDelete.id} />
              <button type="submit" className="rounded-xl bg-red-600 hover:bg-red-700 px-4 py-2.5 text-sm font-bold text-white">
                Eliminar
              </button>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
}

function GenerarModal({ torneo, equipos, onClose }: {
  torneo: TorneoRow; equipos: Opcion[]; onClose: () => void;
}) {
  const numGrupos = numGruposDe(torneo);
  const [state, formAction] = useActionState<ActionState, FormData>(generarCalendarioTorneo, {});
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);

  // Equipos con horario fijo pagado que aún no pueden respetarse en el rol:
  // sin hora elegida, o con una hora que este torneo no tiene
  const horasTorneo = useMemo(() => new Set(
    torneo.horariosPorCancha
      ? Object.values(torneo.horariosPorCancha).flatMap((porCancha) => Object.values(porCancha).flat())
      : torneo.horarios
  ), [torneo]);
  const fijosPendientes = useMemo(() => equipos.filter((e) =>
    torneo.equipoIds.includes(e.id) &&
    Number(e.horarioFijoMonto) > 0 &&
    (!e.horarioFijo || !horasTorneo.has(e.horarioFijo))
  ), [equipos, torneo.equipoIds, horasTorneo]);

  return (
    <Modal open onClose={onClose} title="Generar calendario">
      <form action={formAction} className="space-y-4">
        <input type="hidden" name="id" value={torneo.id} />
        {fijosPendientes.length > 0 && (
          <div className="text-sm text-ink-800 bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 space-y-2">
            <p className="font-bold text-amber-800">
              <Icono nombre="alerta" className="mr-1" />{fijosPendientes.length === 1
                ? `${fijosPendientes[0].nombre} pagó horario fijo y aún no tiene su hora establecida`
                : `Hay equipos que pagaron horario fijo sin su hora establecida: ${fijosPendientes.map((e) => e.nombre).join(", ")}`}
              {fijosPendientes.some((e) => e.horarioFijo) && " (o su hora no existe en este torneo)"}.
            </p>
            <p>Si generas ahora, el rol no les dará su horario. Para establecerlo:</p>
            <ol className="list-decimal pl-5 space-y-1">
              <li>Ve al menú <strong>Equipos</strong>.</li>
              <li>Selecciona el equipo y da clic en <strong>Editar</strong>.</li>
              <li>En <strong>Hora fija</strong>, elige una de los horarios disponibles del torneo.</li>
              <li>Guarda y regresa aquí a <strong>generar el calendario</strong>.</li>
            </ol>
          </div>
        )}
        <p className="text-sm text-ink-700">
          Se generará el rol completo ({torneo.partidosPorEquipo
            ? `${plural(torneo.partidosPorEquipo, "fecha")} garantizadas por equipo`
            : numGrupos >= 2 ? "todos contra todos dentro de cada grupo"
            : `todos contra todos, ${torneo.formato === "ida" ? "solo ida" : "ida y vuelta"}`}) para{" "}
          <strong>{torneo.equipoIds.length} equipos</strong>
          {numGrupos >= 2 && <> en <strong>{numGrupos} grupos</strong> (cada equipo solo juega contra los de su grupo)</>}
          {" "}a partir del {fmtFechaMedia(torneo.fechaInicio)}.
          El torneo pasará a <strong>En curso</strong> y será visible en la página pública.
        </p>
        {numGrupos < 2 && torneo.partidosPorEquipo != null && torneo.equipoIds.length > 2 &&
          torneo.partidosPorEquipo > torneo.equipoIds.length - 1 && (
          <p className="text-sm text-ink-500">
            Las fechas exceden el todos-contra-todos ({torneo.equipoIds.length - 1}): habrá cruces
            repetidos, balanceados automáticamente — ningún par se enfrentará más de{" "}
            {Math.ceil(torneo.partidosPorEquipo / (torneo.equipoIds.length - 1))} veces.
          </p>
        )}
        {torneo.partidos > 0 && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
            Este torneo ya tiene {torneo.partidos} partidos programados: serán reemplazados y se
            perderán las reprogramaciones manuales (fechas, árbitros y URLs de video).
            Si algún partido ya tiene resultado o está en curso, la regeneración se rechazará
            para proteger la tabla y las fichas. Los partidos agregados a mano se conservan.
          </p>
        )}
        <FormError error={state.error} />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-ink-200 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50">
            Cancelar
          </button>
          <SubmitButton>Generar</SubmitButton>
        </div>
      </form>
    </Modal>
  );
}

