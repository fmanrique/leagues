"use client";
import { BarraFiltros, FiltroBuscar, FiltroSelect } from "@/components/admin/Filtros";
import { Icono, TarjetaIcono } from "@/components/Icono";
import { useState, useMemo, useActionState, useEffect, useRef } from "react";
import {
  PageHeader, PrimaryButton, SubmitButton, Modal, ConfirmDeleteModal, Field, inputCls,
  FormError, EmptyState, Badge, TeamBadge, FotoAvatar, Table, Th, Td,
  usePagination, Pagination, useFormDraft, toggleCls
} from "@/components/admin/ui";
import FotoInput from "@/components/admin/FotoInput";
import {
  useSeleccion, ThCasilla, TdCasilla, filaCls, BarraMasiva, ConfirmarMasiva, AvisoSinCambio,
  BOTONES_BASICOS,
} from "@/components/admin/Masivo";
import { leerPosicion, POSICIONES } from "@/lib/posiciones";
import { IMAGE_PRESETS } from "@/lib/image-client";
import { edad, nombreCompleto } from "@/lib/format";
import {
  createJugador, createJugadoresLote, updateJugador, deleteJugador, aprobarJugador, rechazarJugador,
  aprobarFoto, rechazarFoto, aprobarCambios, rechazarCambios, bajaJugadorEquipo,
  accionMasivaJugadores, fusionarJugadores, type ActionState,
} from "./actions";

export interface JugadorRow {
  id: string; equipoId: string;
  nombre: string; apellidoPaterno: string; apellidoMaterno: string;
  fechaNacimiento: string | null;
  estatura: number | null; peso: number | null;
  sexo: string; fotoUrl: string | null; fotoPendienteUrl: string | null;
  cambiosPendientes: Record<string, string | number | null> | null;
  numero: number | null; posicion: string; activo: boolean; aprobado: boolean;
  equipoNombre: string; equipoColor: string;
  /** Tiene goles o tarjetas capturadas: no se puede eliminar */
  conHistorial: boolean;
  goles: number; tarjetas: number;
}

type AccionMasiva = "activar" | "desactivar" | "mover" | "eliminar" | "fusionar";

const CAMPO_LABELS: Record<string, string> = {
  nombre: "Nombre", apellidoPaterno: "Apellido paterno", apellidoMaterno: "Apellido materno",
  fechaNacimiento: "Fecha de nacimiento", numero: "Número", posicion: "Posición",
  estatura: "Estatura (cm)", peso: "Peso (kg)", sexo: "Sexo",
};
const valorCampo = (v: string | number | null | undefined) =>
  v == null || v === "" ? "—" : String(v);

export interface EquipoOption { id: string; nombre: string }

export default function JugadoresClient({ jugadores, equipos, soloEquipo, puedeAprobar, equipoInicial = "", pendientesInicial = false }: {
  jugadores: JugadorRow[]; equipos: EquipoOption[]; soloEquipo: boolean; puedeAprobar: boolean;
  equipoInicial?: string; pendientesInicial?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [equipoFilter, setEquipoFilter] = useState(equipoInicial);
  const [soloPendientes, setSoloPendientes] = useState(pendientesInicial);
  const [modal, setModal] = useState<"create" | "lote" | JugadorRow | null>(null);
  // Remonta el form en "Guardar y agregar otro" (form limpio, mismo equipo)
  const [modalKey, setModalKey] = useState(0);
  const [ultimoEquipo, setUltimoEquipo] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const [avisoForm, setAvisoForm] = useState<string | null>(null);
  // Equipo sugerido al dar de alta: el del filtro, luego el último usado
  const equipoSugerido = equipoFilter || ultimoEquipo || equipos[0]?.id || "";
  // Tras dar de alta con éxito: la lista pasa a filtrar el equipo usado
  // (aunque estuviera en "Todos los equipos") para ver lo recién agregado, y
  // "Guardar y agregar otro" conserva el equipo elegido en el formulario
  const equipoUsado = (id: string) => {
    setUltimoEquipo(id);
    setEquipoFilter(id);
  };
  const [confirmDelete, setConfirmDelete] = useState<JugadorRow | null>(null);
  const [cambiosTarget, setCambiosTarget] = useState<JugadorRow | null>(null);
  const [bajaTarget, setBajaTarget] = useState<JugadorRow | null>(null);
  // Selección para acciones masivas (solo admin de liga)
  const masivo = !soloEquipo;
  const [masiva, setMasiva] = useState<AccionMasiva | null>(null);

  const pendAltas = useMemo(() => jugadores.filter((j) => !j.aprobado).length, [jugadores]);
  const pendFotos = useMemo(() => jugadores.filter((j) => j.aprobado && j.fotoPendienteUrl).length, [jugadores]);
  const pendCambios = useMemo(() => jugadores.filter((j) => j.aprobado && j.cambiosPendientes).length, [jugadores]);
  const pendientes = pendAltas + pendFotos + pendCambios;

  const filtered = useMemo(
    () =>
      jugadores.filter(
        (j) =>
          nombreCompleto(j).toLowerCase().includes(query.toLowerCase()) &&
          (!equipoFilter || j.equipoId === equipoFilter) &&
          (!soloPendientes || !j.aprobado || Boolean(j.fotoPendienteUrl) || Boolean(j.cambiosPendientes))
      ),
    [jugadores, query, equipoFilter, soloPendientes]
  );
  const pag = usePagination(filtered);
  const s = useSeleccion(filtered, pag.slice);

  // Estado y acciones de un jugador: iguales en la tabla y en la tarjeta de celular
  const estados = (j: JugadorRow) => (
                  <span className="inline-flex items-center gap-1.5 flex-wrap">
                    {!j.aprobado
                      ? <Badge tone="ambar">Pendiente</Badge>
                      : j.activo ? <Badge tone="lima">Activo</Badge> : <Badge tone="gris">Inactivo</Badge>}
                    {j.aprobado && j.fotoPendienteUrl && (
                      <Badge tone="ambar">{puedeAprobar ? "Foto por aprobar" : "Foto enviada"}</Badge>
                    )}
                    {j.aprobado && j.cambiosPendientes && (
                      <Badge tone="ambar">{puedeAprobar ? "Cambios por aprobar" : "Cambios enviados"}</Badge>
                    )}
                  </span>
  );
  const acciones = (j: JugadorRow) => (
    <>
                  {!j.aprobado && puedeAprobar ? (
                    <AprobarRechazarBotones id={j.id} nombre={nombreCompleto(j)} />
                  ) : j.aprobado && j.fotoPendienteUrl && puedeAprobar ? (
                    <FotoPendienteBotones id={j.id} fotoPendienteUrl={j.fotoPendienteUrl} />
                  ) : null}
                  {j.aprobado && j.cambiosPendientes && puedeAprobar && (
                    <button
                      onClick={() => setCambiosTarget(j)}
                      className="text-amber-700 hover:text-amber-900 font-semibold text-xs mr-3"
                    >
                      Revisar cambios
                    </button>
                  )}
                  {/* Credencial individual (p. ej. para reponer una perdida) */}
                  {j.aprobado && j.activo && (
                    <a
                      href={`/api/credenciales/${j.equipoId}?jugador=${j.id}`} target="_blank" rel="noopener"
                      title="Credencial en PDF"
                      className="text-azul-600 hover:text-azul-800 font-semibold text-xs mr-3"
                    >
                      Credencial
                    </a>
                  )}
                  <button
                    onClick={() => setModal(j)}
                    className="text-azul-600 hover:text-azul-800 font-semibold text-xs mr-3"
                  >
                    Editar
                  </button>
                  {/* El capitán no borra jugadores aprobados: los da de baja
                      (se conserva el historial). Eliminar queda para la liga o
                      para que el capitán deshaga su propia alta pendiente */}
                  {soloEquipo && j.aprobado && j.activo && (
                    <button
                      onClick={() => setBajaTarget(j)}
                      className="text-red-500 hover:text-red-700 font-semibold text-xs"
                    >
                      Dar de baja
                    </button>
                  )}
                  {((soloEquipo && !j.aprobado) || (!soloEquipo && j.aprobado)) && (
                    <button
                      onClick={() => setConfirmDelete(j)}
                      className="text-red-500 hover:text-red-700 font-semibold text-xs"
                    >
                      Eliminar
                    </button>
                  )}
    </>
  );

  return (
    <div>
      <PageHeader
        wrap
        title="Jugadores"
        subtitle={soloEquipo ? `${jugadores.length} jugadores en tu equipo` : `${jugadores.length} jugadores en la liga`}
      >
        <button
          onClick={() => { setAviso(null); setModal("lote"); }}
          title="Capturar varios jugadores en una tabla"
          className="flex-1 sm:flex-none justify-center inline-flex items-center gap-2 rounded-xl border border-ink-200 bg-white px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50 hover:border-azul-600 whitespace-nowrap transition-colors"
        >
          <Icono nombre="usuarios-mas" className="text-lg text-azul-600" /> Agregar varios
        </button>
        <PrimaryButton className="flex-1 sm:flex-none justify-center" onClick={() => { setAviso(null); setAvisoForm(null); setModal("create"); }}>
          <Icono nombre="usuario-mas" className="text-lg" /> Nuevo jugador
        </PrimaryButton>
      </PageHeader>

      <BarraFiltros onLimpiar={query || equipoFilter ? () => { setQuery(""); setEquipoFilter(""); } : null}>
        <FiltroBuscar valor={query} onCambiar={setQuery} placeholder="Nombre del jugador…" etiqueta="Buscar jugador" />
        {!soloEquipo && (
          <FiltroSelect etiqueta="Equipo" todos="Todos los equipos" valor={equipoFilter} onCambiar={setEquipoFilter}
            opciones={equipos.map((eq) => ({ value: eq.id, label: eq.nombre }))} />
        )}
      </BarraFiltros>

      {aviso && (
        <div role="status" className="flex items-center justify-between gap-3 bg-lima-500/15 border border-lima-600/40 rounded-xl px-4 py-3 mb-4 text-sm font-semibold text-lima-900">
          <p><Icono nombre="check" className="mr-1" />{aviso}</p>
          <button onClick={() => setAviso(null)} className="font-semibold text-ink-500 hover:text-ink-800" aria-label="Cerrar aviso"><Icono nombre="cerrar" className="text-lg" /></button>
        </div>
      )}

      {pendientes > 0 && (
        <div className="flex items-center justify-between gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mb-4 text-sm">
          <p className="text-ink-800">
            {[
              pendAltas > 0 && `${pendAltas} jugador${pendAltas === 1 ? "" : "es"}`,
              pendFotos > 0 && `${pendFotos} foto${pendFotos === 1 ? "" : "s"}`,
              pendCambios > 0 && `${pendCambios} cambio${pendCambios === 1 ? "" : "s"} de datos`,
            ].filter(Boolean).join(" y ")}
            {" "}pendiente{pendientes === 1 ? "" : "s"} de aprobación
            {soloEquipo && " por el administrador de la liga"}
          </p>
          <button
            onClick={() => setSoloPendientes((v) => !v)}
            className="font-semibold text-azul-600 hover:text-azul-800 whitespace-nowrap"
          >
            {soloPendientes ? "Ver todos" : "Ver pendientes"}
          </button>
        </div>
      )}

      {masivo && (
        <BarraMasiva s={s} filtrando={!!(query || equipoFilter || soloPendientes)} onAccion={setMasiva}
          botones={[
            BOTONES_BASICOS.activar, BOTONES_BASICOS.desactivar,
            { accion: "mover", label: "Mover de equipo", icono: "mover" },
            { accion: "fusionar", label: "Fusionar duplicados", icono: "fusionar" },
            BOTONES_BASICOS.eliminar,
          ]} />
      )}

      {filtered.length === 0 ? (
        <div className="bg-white rounded-xl border border-ink-200 shadow-sm">
          <EmptyState icon="jugadores" text={query || equipoFilter ? "Sin resultados para la búsqueda" : "Aún no hay jugadores"} />
        </div>
      ) : (
        <>
        {/* Celular: una tarjeta por jugador, con sus acciones a la vista */}
        <ul className="md:hidden space-y-2.5">
          {pag.slice.map((j) => {
            const e = edad(j.fechaNacimiento);
            return (
              <li key={j.id} className={`rounded-xl border shadow-sm p-3.5 ${masivo && s.marcada(j.id) ? "bg-azul-50 border-azul-400" : "bg-white border-ink-200"}`}>
                <div className="flex items-center gap-3">
                  {masivo && (
                    <input type="checkbox" aria-label={`Seleccionar ${nombreCompleto(j)}`} checked={s.marcada(j.id)}
                      onChange={(ev) => s.marcar([j.id], ev.target.checked)} className="w-5 h-5 accent-azul-600 shrink-0" />
                  )}
                  <FotoAvatar nombre={nombreCompleto(j)} fotoUrl={j.fotoUrl} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-ink-900 leading-snug">{nombreCompleto(j)}</p>
                    <p className="text-xs text-ink-500 mt-0.5">
                      {[!soloEquipo && j.equipoNombre, j.posicion, e != null && `${e} años`].filter(Boolean).join(" · ") || "Sin posición"}
                    </p>
                  </div>
                  <span className="brand-title text-2xl text-azul-600 shrink-0">{j.numero != null ? `#${j.numero}` : "—"}</span>
                </div>
                <div className="mt-3 pt-2 border-t border-ink-100 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  {estados(j)}
                  <div className="[&_button]:py-1.5 [&_button]:text-sm [&_a]:py-1.5 [&_a]:text-sm">{acciones(j)}</div>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="hidden md:block">
        <Table
          head={<>
            {masivo && <ThCasilla s={s} />}
            <Th>Jugador</Th>
            <Th>Equipo</Th>
            <Th className="text-center">Número</Th>
            <Th>Posición</Th>
            <Th className="text-center">Edad</Th>
            <Th>Estado</Th>
            <Th className="text-right">Acciones</Th>
          </>}
        >
          {pag.slice.map((j) => {
            const e = edad(j.fechaNacimiento);
            return (
              <tr key={j.id} className={filaCls(masivo && s.marcada(j.id))}>
                {masivo && <TdCasilla s={s} id={j.id} nombre={nombreCompleto(j)} />}
                <Td>
                  <div className="flex items-center gap-3">
                    <FotoAvatar nombre={nombreCompleto(j)} fotoUrl={j.fotoUrl} />
                    <div className="font-semibold text-ink-900">{nombreCompleto(j)}</div>
                  </div>
                </Td>
                <Td>
                  <div className="flex items-center gap-2">
                    <TeamBadge nombre={j.equipoNombre} color={j.equipoColor} size={24} />
                    <span>{j.equipoNombre}</span>
                  </div>
                </Td>
                <Td className="text-center font-semibold">{j.numero ?? "—"}</Td>
                <Td>{j.posicion || "—"}</Td>
                <Td className="text-center">{e ?? "—"}</Td>
                <Td>
                  {estados(j)}
                </Td>
                <Td className="text-right">
                  {acciones(j)}
                </Td>
              </tr>
            );
          })}
        </Table>
        </div>
        </>
      )}
      <Pagination page={pag.page} totalPages={pag.totalPages} total={pag.total} onPage={pag.setPage} pageSize={pag.pageSize} onPageSize={pag.setPageSize} />

      {modal === "lote" && (
        <JugadoresLoteModal
          equipos={equipos}
          modoEquipo={soloEquipo}
          equipoDefault={equipoSugerido}
          onEquipo={equipoUsado}
          onDone={(n) => {
            setModal(null);
            setAviso(`${n} jugador${n === 1 ? "" : "es"} agregado${n === 1 ? "" : "s"}${soloEquipo ? ", pendientes de aprobación por la liga" : ""}.`);
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal && modal !== "lote" && (
        <JugadorFormModal
          key={modalKey}
          jugador={modal === "create" ? null : modal}
          equipos={equipos}
          modoEquipo={soloEquipo}
          equipoDefault={equipoSugerido}
          onEquipo={equipoUsado}
          aviso={modal === "create" ? avisoForm : null}
          onOtro={(nombre) => {
            setAvisoForm(`${nombre} agregado${soloEquipo ? " (pendiente de aprobación)" : ""}. Captura el siguiente.`);
            setModalKey((k) => k + 1);
          }}
          onClose={() => setModal(null)}
        />
      )}

      {cambiosTarget && (
        <CambiosPendientesModal jugador={cambiosTarget} onClose={() => setCambiosTarget(null)} />
      )}

      {masiva === "fusionar" && (
        <FusionarModal
          jugadores={s.seleccionados}
          onClose={() => setMasiva(null)}
          onDone={(mensaje) => {
            setMasiva(null);
            setAviso(mensaje);
            s.setSel(new Set());
          }}
        />
      )}

      {masiva && masiva !== "fusionar" && (
        <MasivaModal
          accion={masiva}
          jugadores={s.seleccionados}
          equipos={equipos}
          onClose={() => setMasiva(null)}
          onDone={(mensaje, quedan) => {
            setMasiva(null);
            setAviso(mensaje);
            // Se quitan de la selección los que ya se procesaron (en eliminar quedan los que tienen historial)
            s.setSel(new Set(quedan));
          }}
        />
      )}

      {bajaTarget && (
        <BajaJugadorModal jugador={bajaTarget} onClose={() => setBajaTarget(null)} />
      )}

      {confirmDelete && (
        <ConfirmDeleteModal
          open
          onClose={() => setConfirmDelete(null)}
          title="Eliminar jugador"
          action={deleteJugador}
          itemId={confirmDelete.id}
        >
          <p className="text-sm text-ink-700 mb-1">
            ¿Eliminar <strong>{nombreCompleto(confirmDelete)}</strong>?
          </p>
          <p className="text-sm text-red-600 mb-5">
            {confirmDelete.aprobado
              ? "Solo es posible si no tiene goles ni tarjetas capturadas (con historial, mejor desactívalo). Esta acción no se puede deshacer."
              : "El alta pendiente se descartará. Esta acción no se puede deshacer."}
          </p>
        </ConfirmDeleteModal>
      )}
    </div>
  );
}

/** Aprobar/Rechazar un alta pendiente; el error se muestra en línea, no como tooltip. */
function AprobarRechazarBotones({ id, nombre }: { id: string; nombre: string }) {
  const [stateA, aprobar, aprobando] = useActionState<ActionState, FormData>(aprobarJugador, {});
  const [stateR, rechazar, rechazando] = useActionState<ActionState, FormData>(rechazarJugador, {});
  const [confirmar, setConfirmar] = useState(false);
  const error = stateA.error ?? stateR.error;
  return (
    <span className="inline-flex items-center gap-3 mr-3">
      <form action={aprobar} className="inline">
        <input type="hidden" name="id" value={id} />
        <button type="submit" disabled={aprobando || rechazando} className="text-lima-700 hover:text-lima-900 font-semibold text-xs disabled:opacity-50">
          {aprobando ? "Aprobando…" : "Aprobar"}
        </button>
      </form>
      {confirmar ? (
        <form action={rechazar} className="inline" onSubmit={() => setConfirmar(false)}>
          <input type="hidden" name="id" value={id} />
          <button type="submit" disabled={aprobando || rechazando} className="text-red-600 hover:text-red-800 font-bold text-xs disabled:opacity-50">
            {rechazando ? "Rechazando…" : `¿Rechazar a ${nombre.split(" ")[0]}?`}
          </button>
        </form>
      ) : (
        <button onClick={() => setConfirmar(true)} className="text-red-500 hover:text-red-700 font-semibold text-xs">
          Rechazar
        </button>
      )}
      {error && <span className="text-xs text-red-600 font-semibold">{error}</span>}
    </span>
  );
}

/** Aprobar/Rechazar la foto propuesta por el equipo, con vista previa. */
function FotoPendienteBotones({ id, fotoPendienteUrl }: { id: string; fotoPendienteUrl: string }) {
  const [stateA, aprobar, aprobando] = useActionState<ActionState, FormData>(aprobarFoto, {});
  const [stateR, rechazar, rechazando] = useActionState<ActionState, FormData>(rechazarFoto, {});
  const [confirmar, setConfirmar] = useState(false);
  const error = stateA.error ?? stateR.error;
  return (
    <span className="inline-flex items-center gap-2 mr-3 align-middle">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={fotoPendienteUrl}
        alt="Foto propuesta"
        title="Foto propuesta por el equipo"
        className="w-7 h-7 rounded-full object-cover border-2 border-amber-400"
      />
      <form action={aprobar} className="inline">
        <input type="hidden" name="id" value={id} />
        <button type="submit" disabled={aprobando || rechazando} className="text-lima-700 hover:text-lima-900 font-semibold text-xs disabled:opacity-50">
          {aprobando ? "Aprobando…" : "Aprobar foto"}
        </button>
      </form>
      {confirmar ? (
        <form action={rechazar} className="inline" onSubmit={() => setConfirmar(false)}>
          <input type="hidden" name="id" value={id} />
          <button type="submit" disabled={aprobando || rechazando} className="text-red-600 hover:text-red-800 font-bold text-xs disabled:opacity-50">
            {rechazando ? "…" : "¿Descartar la foto propuesta?"}
          </button>
        </form>
      ) : (
        <button onClick={() => setConfirmar(true)} disabled={aprobando || rechazando} className="text-red-500 hover:text-red-700 font-semibold text-xs disabled:opacity-50">
          Rechazar foto
        </button>
      )}
      {error && <span className="text-xs text-red-600 font-semibold">{error}</span>}
    </span>
  );
}

/** Diff de la propuesta del equipo, con Aprobar/Rechazar para la liga. */
function CambiosPendientesModal({ jugador, onClose }: { jugador: JugadorRow; onClose: () => void }) {
  const [stateA, aprobar, aprobando] = useActionState<ActionState, FormData>(aprobarCambios, {});
  const [stateR, rechazar, rechazando] = useActionState<ActionState, FormData>(rechazarCambios, {});
  useEffect(() => { if (stateA.ok || stateR.ok) onClose(); }, [stateA.ok, stateR.ok, onClose]);
  const cambios = jugador.cambiosPendientes ?? {};

  return (
    <Modal open onClose={onClose} title={`Cambios propuestos: ${nombreCompleto(jugador)}`}>
      <div className="space-y-4">
        <p className="text-sm text-ink-700">
          El equipo <strong>{jugador.equipoNombre}</strong> propone estos cambios. Al aprobarlos
          se vuelven los datos oficiales del jugador.
        </p>
        <div className="rounded-xl border border-ink-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-ink-100 text-left text-xs uppercase tracking-wider text-ink-500">
                <th className="px-4 py-2.5 font-semibold">Campo</th>
                <th className="px-4 py-2.5 font-semibold">Actual</th>
                <th className="px-4 py-2.5 font-semibold">Propuesto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {Object.entries(cambios).map(([campo, propuesto]) => (
                <tr key={campo}>
                  <td className="px-4 py-2.5 font-semibold text-ink-700">{CAMPO_LABELS[campo] ?? campo}</td>
                  <td className="px-4 py-2.5 text-ink-500 line-through">
                    {valorCampo(jugador[campo as keyof JugadorRow] as string | number | null)}
                  </td>
                  <td className="px-4 py-2.5 font-semibold text-ink-900">{valorCampo(propuesto)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <FormError error={stateA.error ?? stateR.error} />
        <div className="flex justify-end gap-2">
          <form action={rechazar}>
            <input type="hidden" name="id" value={jugador.id} />
            <button type="submit" disabled={aprobando || rechazando} className="rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50">
              {rechazando ? "Rechazando…" : "Rechazar"}
            </button>
          </form>
          <form action={aprobar}>
            <input type="hidden" name="id" value={jugador.id} />
            <button type="submit" disabled={aprobando || rechazando} className="rounded-xl bg-azul-600 hover:bg-azul-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
              {aprobando ? "Aprobando…" : "Aprobar cambios"}
            </button>
          </form>
        </div>
      </div>
    </Modal>
  );
}

/** Baja directa por el capitán: desactiva al jugador conservando su historial. */
function BajaJugadorModal({ jugador, onClose }: { jugador: JugadorRow; onClose: () => void }) {
  const [state, formAction] = useActionState<ActionState, FormData>(bajaJugadorEquipo, {});
  useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);

  return (
    <Modal open onClose={onClose} title="Dar de baja al jugador">
      <form action={formAction} className="space-y-4">
        <input type="hidden" name="id" value={jugador.id} />
        <p className="text-sm text-ink-700">
          ¿Dar de baja a <strong>{nombreCompleto(jugador)}</strong>? Conserva todos sus goles,
          tarjetas e historial, pero deja de aparecer en la página pública y ya no puede
          alinearse en fichas. Para reactivarlo, contacta al administrador de la liga.
        </p>
        <FormError error={state.error} />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-ink-200 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50">
            Cancelar
          </button>
          <SubmitButton pendingLabel="Dando de baja…">Dar de baja</SubmitButton>
        </div>
      </form>
    </Modal>
  );
}

function JugadorFormModal({ jugador, equipos, modoEquipo, equipoDefault, onEquipo, aviso, onOtro, onClose }: {
  jugador: JugadorRow | null; equipos: EquipoOption[]; modoEquipo?: boolean;
  equipoDefault: string; onEquipo: (id: string) => void; aviso?: string | null;
  onOtro: (nombre: string) => void; onClose: () => void;
}) {
  const avisoAprobacion = modoEquipo && !jugador;
  const action = jugador ? updateJugador : createJugador;
  const [state, formAction] = useActionState<ActionState, FormData>(action, {});
  const { enviar, formKey, valor, marcado } = useFormDraft(formAction, state.error);
  // Último envío: ¿pidió "Guardar y agregar otro"? y con qué nombre
  const otro = useRef<{ si: boolean; nombre: string; equipo: string }>({ si: false, nombre: "", equipo: "" });

  useEffect(() => {
    if (!state.ok) return;
    // Solo altas: el equipo usado pasa a la lista y al siguiente formulario
    if (!jugador && otro.current.equipo) onEquipo(otro.current.equipo);
    if (otro.current.si) onOtro(otro.current.nombre);
    else onClose();
  }, [state, onClose, onOtro, onEquipo, jugador]);

  const enviarConModo = (fd: FormData) => {
    const equipo = fd.get("equipoId");
    otro.current = {
      si: fd.get("_otro") === "1",
      nombre: String(fd.get("nombre") ?? "").trim(),
      equipo: typeof equipo === "string" ? equipo : "",
    };
    enviar(fd);
  };

  return (
    <Modal open onClose={onClose} title={jugador ? "Editar jugador" : "Nuevo jugador"} wide>
      <form key={formKey} action={enviarConModo} className="space-y-4">
        {jugador && <input type="hidden" name="id" value={jugador.id} />}
        {aviso && (
          <p role="status" className="text-sm font-semibold bg-lima-500/15 border border-lima-600/40 rounded-xl px-4 py-3 text-lima-900"><Icono nombre="check" className="mr-1" />{aviso}</p>
        )}
        {avisoAprobacion && (
          <p className="text-sm bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-ink-800">
            El jugador quedará <strong>pendiente de aprobación</strong> por el administrador de la liga
            antes de aparecer en la página pública y en las fichas.
          </p>
        )}
        {modoEquipo && jugador && (
          <p className="text-sm bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-ink-800">
            Los cambios quedarán <strong>pendientes de aprobación</strong> por el administrador de
            la liga antes de aplicarse.
            {jugador.cambiosPendientes && " Ya enviaste cambios: un envío nuevo reemplaza la propuesta anterior."}
          </p>
        )}
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Foto del jugador" className="sm:col-span-2">
            <FotoInput
              name="foto"
              currentUrl={(modoEquipo ? jugador?.fotoPendienteUrl : null) ?? jugador?.fotoUrl ?? null}
              forma="circulo"
              preset={IMAGE_PRESETS.foto}
              label="Foto"
              permitirQuitar={!modoEquipo}
            />
          </Field>
          {equipos.length === 1 ? (
            // Un solo equipo posible (capitán): no hay nada que elegir
            <div className="sm:col-span-2 flex items-center gap-2 text-sm text-ink-600">
              <input type="hidden" name="equipoId" value={equipos[0].id} />
              Equipo: <strong className="text-ink-900">{equipos[0].nombre}</strong>
            </div>
          ) : (
            <Field label="Equipo" htmlFor="ju-equipoId" className="sm:col-span-2">
              <select
                id="ju-equipoId"
                name="equipoId"
                required
                defaultValue={valor("equipoId", jugador?.equipoId ?? equipoDefault)}
                className={inputCls}
              >
                {equipos.map((eq) => (
                  <option key={eq.id} value={eq.id}>{eq.nombre}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Nombre" htmlFor="ju-nombre">
            <input id="ju-nombre" name="nombre" required defaultValue={valor("nombre", jugador?.nombre)} className={inputCls} />
          </Field>
          <Field label="Apellido paterno" htmlFor="ju-apellidoPaterno">
            <input id="ju-apellidoPaterno" name="apellidoPaterno" defaultValue={valor("apellidoPaterno", jugador?.apellidoPaterno)} className={inputCls} />
          </Field>
          <Field label="Apellido materno" htmlFor="ju-apellidoMaterno">
            <input id="ju-apellidoMaterno" name="apellidoMaterno" defaultValue={valor("apellidoMaterno", jugador?.apellidoMaterno)} className={inputCls} />
          </Field>
          <Field label="Fecha de nacimiento" htmlFor="ju-fechaNacimiento">
            <input id="ju-fechaNacimiento" name="fechaNacimiento" type="date" defaultValue={valor("fechaNacimiento", jugador?.fechaNacimiento ?? "")} className={inputCls} />
          </Field>
          <Field label="Número (opcional)" htmlFor="ju-numero">
            <input id="ju-numero" name="numero" type="number" min={0} max={999} defaultValue={valor("numero", jugador?.numero ?? "")} className={inputCls} />
          </Field>
          <Field label="Posición (opcional)" htmlFor="ju-posicion">
            <select id="ju-posicion" name="posicion" defaultValue={valor("posicion", jugador?.posicion)} className={inputCls}>
              <option value="">Sin especificar</option>
              {POSICIONES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </Field>
          <Field label="Estatura (cm)" htmlFor="ju-estatura">
            <input id="ju-estatura" name="estatura" type="number" min={50} max={250} defaultValue={valor("estatura", jugador?.estatura ?? "")} className={inputCls} />
          </Field>
          <Field label="Peso (kg)" htmlFor="ju-peso">
            <input id="ju-peso" name="peso" type="number" min={20} max={300} defaultValue={valor("peso", jugador?.peso ?? "")} className={inputCls} />
          </Field>
          <Field label="Sexo" htmlFor="ju-sexo">
            <select id="ju-sexo" name="sexo" defaultValue={valor("sexo", jugador?.sexo || "hombre")} className={inputCls}>
              <option value="hombre">Hombre</option>
              <option value="mujer">Mujer</option>
            </select>
          </Field>
        </div>
        {modoEquipo ? (
          // El capitán no maneja el estado activo desde aquí: las altas nacen
          // activas y la baja tiene su propio botón (con aviso a la liga)
          <input type="hidden" name="activo" value="on" />
        ) : (
          <label className="flex items-center gap-2 text-sm text-ink-700">
            <input role="switch" type="checkbox" name="activo" defaultChecked={marcado("activo", jugador?.activo ?? true)} className={toggleCls} />
            Jugador activo
          </label>
        )}
        <FormError error={state.error} />
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-ink-200 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50">
            Cancelar
          </button>
          {!jugador && (
            <button
              type="submit"
              name="_otro"
              value="1"
              className="rounded-xl border border-azul-200 px-4 py-2.5 text-sm font-semibold text-azul-700 hover:bg-azul-50"
            >
              Guardar y agregar otro
            </button>
          )}
          <SubmitButton pendingLabel={modoEquipo && jugador ? "Enviando…" : "Guardando…"}>
            {jugador ? (modoEquipo ? "Enviar cambios" : "Guardar cambios") : "Crear jugador"}
          </SubmitButton>
        </div>
      </form>
    </Modal>
  );
}

type FilaLote = { nombre: string; apellidoPaterno: string; apellidoMaterno: string; numero: string; posicion: string };
const filaVacia = (): FilaLote => ({ nombre: "", apellidoPaterno: "", apellidoMaterno: "", numero: "", posicion: "" });
const COLUMNAS_LOTE: { key: keyof FilaLote; label: string; cls: string }[] = [
  { key: "nombre", label: "Nombre *", cls: "" },
  { key: "apellidoPaterno", label: "Apellido paterno", cls: "" },
  { key: "apellidoMaterno", label: "Apellido materno", cls: "" },
  { key: "numero", label: "Número", cls: "w-20" },
  { key: "posicion", label: "Posición", cls: "min-w-32" },
];

/**
 * Alta de varios jugadores de un equipo en una lista. Acepta pegar desde
 * Excel: cada renglón es un jugador y las columnas van en el orden de la tabla.
 */
function JugadoresLoteModal({ equipos, modoEquipo, equipoDefault, onEquipo, onDone, onClose }: {
  equipos: EquipoOption[]; modoEquipo: boolean; equipoDefault: string;
  onEquipo: (id: string) => void; onDone: (n: number) => void; onClose: () => void;
}) {
  const [state, formAction, pending] = useActionState(createJugadoresLote, {});
  const [equipoId, setEquipoId] = useState(equipoDefault);
  const [filas, setFilas] = useState<FilaLote[]>(() => Array.from({ length: 5 }, filaVacia));

  useEffect(() => {
    if (!state.ok) return;
    onEquipo(equipoId);
    onDone(state.creados ?? 0);
  }, [state, onDone, onEquipo, equipoId]);

  const capturadas = filas.filter((f) => f.nombre.trim()).length;
  const setCampo = (i: number, key: keyof FilaLote, v: string) =>
    setFilas((fs) => fs.map((f, j) => (j === i ? { ...f, [key]: v } : f)));

  /** Pegar varias celdas/renglones desde una hoja de cálculo. */
  const onPaste = (i: number, col: number) => (e: React.ClipboardEvent<HTMLInputElement>) => {
    const texto = e.clipboardData.getData("text");
    if (!texto.includes("\t") && !texto.includes("\n")) return;
    e.preventDefault();
    const renglones = texto.replace(/\r/g, "").split("\n").filter((r, k, arr) => r.trim() || k < arr.length - 1);
    setFilas((fs) => {
      const nuevas = [...fs];
      renglones.forEach((r, k) => {
        const celdas = r.split("\t");
        const fila = { ...(nuevas[i + k] ?? filaVacia()) };
        celdas.forEach((c, m) => {
          const col2 = COLUMNAS_LOTE[col + m];
          if (col2) fila[col2.key] = col2.key === "posicion" ? leerPosicion(c) : c.trim();
        });
        nuevas[i + k] = fila;
      });
      return nuevas;
    });
  };

  return (
    <Modal open onClose={onClose} title="Agregar varios jugadores" wide>
      <form
        action={(fd) => {
          fd.set("filas", JSON.stringify(filas));
          fd.set("equipoId", equipoId);
          formAction(fd);
        }}
        // React reinicia el formulario aunque haya error: se conserva lo elegido
        onReset={(e) => e.preventDefault()}
        className="space-y-4"
      >
        {modoEquipo ? (
          <p className="text-sm bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-ink-800">
            Los jugadores quedarán <strong>pendientes de aprobación</strong> por el administrador de la liga.
          </p>
        ) : (
          <Field label="Equipo" htmlFor="lote-equipo">
            <select id="lote-equipo" value={equipoId} onChange={(e) => setEquipoId(e.target.value)} className={inputCls} required>
              {equipos.map((eq) => <option key={eq.id} value={eq.id}>{eq.nombre}</option>)}
            </select>
          </Field>
        )}
        <p className="text-xs text-ink-500">
          Solo el nombre es obligatorio. Puedes pegar una lista desde Excel: un jugador por renglón,
          con las columnas en este orden. La foto y los demás datos se completan después en Editar.
        </p>
        <div className="overflow-x-auto -mx-1 px-1">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-ink-500">
                <th className="w-6" />
                {COLUMNAS_LOTE.map((c) => <th key={c.key} className={`px-1 pb-1.5 font-semibold ${c.cls}`}>{c.label}</th>)}
                <th className="w-6" />
              </tr>
            </thead>
            <tbody>
              {filas.map((f, i) => (
                <tr key={i}>
                  <td className="text-xs text-ink-400 text-right pr-1">{i + 1}</td>
                  {COLUMNAS_LOTE.map((c, col) => (
                    <td key={c.key} className={`p-1 ${c.cls}`}>
                      {c.key === "posicion" ? (
                        <select aria-label={`Posición del renglón ${i + 1}`} value={f.posicion}
                          onChange={(e) => setCampo(i, "posicion", e.target.value)} className={`${inputCls} py-2`}>
                          <option value="">—</option>
                          {POSICIONES.map((p) => <option key={p} value={p}>{p}</option>)}
                        </select>
                      ) : <input
                        aria-label={`${c.label.replace(" *", "")} del renglón ${i + 1}`}
                        value={f[c.key]}
                        onChange={(e) => setCampo(i, c.key, e.target.value)}
                        onPaste={onPaste(i, col)}
                        inputMode={c.key === "numero" ? "numeric" : undefined}
                        className={`${inputCls} py-2`}
                      />}
                    </td>
                  ))}
                  <td className="p-1">
                    {filas.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setFilas((fs) => fs.filter((_, j) => j !== i))}
                        className="text-ink-400 hover:text-red-600"
                        aria-label={`Quitar renglón ${i + 1}`}
                      >
                        <Icono nombre="cerrar" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button
          type="button"
          onClick={() => setFilas((fs) => [...fs, ...Array.from({ length: 5 }, filaVacia)])}
          className="inline-flex items-center gap-1 text-sm font-semibold text-azul-600 hover:text-azul-800"
        >
          <Icono nombre="mas" /> 5 renglones más
        </button>
        <FormError error={state.error} />
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-ink-200 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={pending || capturadas === 0}
            className="rounded-xl bg-azul-600 hover:bg-azul-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
          >
            {pending ? "Guardando…" : `Agregar ${capturadas || ""} jugador${capturadas === 1 ? "" : "es"}`.replace("  ", " ")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

const TEXTO_MASIVA: Record<AccionMasiva, { titulo: string; boton: string }> = {
  activar: { titulo: "Activar jugadores", boton: "Activar" },
  desactivar: { titulo: "Desactivar jugadores", boton: "Desactivar" },
  mover: { titulo: "Mover de equipo", boton: "Mover" },
  eliminar: { titulo: "Eliminar jugadores", boton: "Eliminar" },
  fusionar: { titulo: "Fusionar jugadores duplicados", boton: "Fusionar" },
};

/**
 * Fusionar duplicados: la liga elige cuál registro conservar; los goles,
 * tarjetas e historial de los demás pasan a ese y los demás se eliminan.
 */
function FusionarModal({ jugadores, onClose, onDone }: {
  jugadores: JugadorRow[]; onClose: () => void; onDone: (mensaje: string) => void;
}) {
  // Sugerido: el que más historial tiene (y, a igualdad, el aprobado/activo)
  const sugerido = [...jugadores].sort((a, b) =>
    (b.goles + b.tarjetas) - (a.goles + a.tarjetas) || Number(b.aprobado) - Number(a.aprobado) || Number(b.activo) - Number(a.activo)
  )[0];
  const [principal, setPrincipal] = useState(sugerido?.id ?? "");
  const equipos = new Set(jugadores.map((j) => j.equipoId));
  const elegido = jugadores.find((j) => j.id === principal);
  const pocos = jugadores.length < 2;
  const muchos = jugadores.length > 10;

  return (
    <ConfirmarMasiva
      titulo={TEXTO_MASIVA.fusionar.titulo}
      intro={pocos
        ? "Selecciona al menos 2 registros del mismo jugador para fusionarlos."
        : <>Elige el registro que se <strong>conserva</strong>. Los goles, tarjetas e historial de los demás pasan a ese, y los demás se eliminan.</>}
      accion="fusionar"
      items={[]}
      action={fusionarJugadores}
      afectados={pocos || muchos ? 0 : jugadores.length}
      boton="Fusionar"
      deshabilitado={!elegido}
      onClose={onClose}
      onDone={(m) => onDone(m)}
      campos={
        <fieldset className="space-y-2">
          <legend className="sr-only">Registro que se conserva</legend>
          {jugadores.map((j) => (
            <label key={j.id}
              className="flex items-center gap-3 rounded-xl border border-ink-200 px-3 py-2.5 text-sm cursor-pointer has-checked:border-azul-500 has-checked:bg-azul-600/5">
              <input type="hidden" name="ids" value={j.id} />
              <input type="radio" name="principal" value={j.id} checked={principal === j.id}
                onChange={() => setPrincipal(j.id)} className="w-4 h-4 accent-azul-600" />
              <FotoAvatar fotoUrl={j.fotoUrl} nombre={j.nombre} size={32} />
              <span className="flex-1 min-w-0">
                <span className="block font-semibold text-ink-900 truncate">{nombreCompleto(j)}</span>
                <span className="block text-xs text-ink-500 truncate">
                  {j.equipoNombre}{j.numero != null ? ` · #${j.numero}` : ""}
                  {j.fechaNacimiento ? ` · nac. ${j.fechaNacimiento}` : ""}
                  {!j.activo ? " · inactivo" : ""}{!j.aprobado ? " · por aprobar" : ""}
                </span>
              </span>
              <span className="text-xs text-ink-500 whitespace-nowrap">
                <Icono nombre="balon" titulo="Goles" /> {j.goles} · <TarjetaIcono tipo="amarilla" /> {j.tarjetas}
              </span>
            </label>
          ))}
        </fieldset>
      }
      extra={!pocos && (
        <div className="space-y-1 text-xs text-ink-500">
          {muchos && <p className="font-semibold text-red-600">Fusiona máximo 10 registros a la vez.</p>}
          <p>Los datos que le falten al que se conserva (foto, número, fecha de nacimiento…) se llenan con los de los otros.</p>
          {equipos.size > 1 && elegido && (
            <p className="font-semibold text-amber-700">
              Son de equipos distintos: el jugador queda en <strong>{elegido.equipoNombre}</strong>. Sus goles y
              tarjetas siguen contando para el equipo con el que los hizo.
            </p>
          )}
          <p className="font-semibold text-ink-700">No se puede deshacer.</p>
        </div>
      )}
    />
  );
}

/** Confirmación de una acción sobre varios jugadores, con la lista de a quiénes afecta. */
function MasivaModal({ accion, jugadores, equipos, onClose, onDone }: {
  accion: AccionMasiva; jugadores: JugadorRow[]; equipos: EquipoOption[];
  onClose: () => void; onDone: (mensaje: string, quedan: string[]) => void;
}) {
  const [destino, setDestino] = useState("");
  const conHistorial = accion === "eliminar" ? jugadores.filter((j) => j.conHistorial) : [];
  const sinCambio =
    accion === "activar" ? jugadores.filter((j) => j.activo).length
    : accion === "desactivar" ? jugadores.filter((j) => !j.activo).length
    : accion === "mover" && destino ? jugadores.filter((j) => j.equipoId === destino).length
    : 0;
  const afectados = jugadores.length - conHistorial.length - sinCambio;
  const nombreDestino = equipos.find((e) => e.id === destino)?.nombre;
  const n = jugadores.length;
  const h = conHistorial.length;

  return (
    <ConfirmarMasiva
      titulo={TEXTO_MASIVA[accion].titulo}
      intro={<>Vas a {accion} a <strong>{n} jugador{n === 1 ? "" : "es"}</strong>
        {accion === "mover" && nombreDestino && <> al equipo <strong>{nombreDestino}</strong></>}:</>}
      accion={accion}
      action={accionMasivaJugadores}
      items={jugadores.map((j) => ({
        id: j.id, nombre: nombreCompleto(j), detalle: j.equipoNombre,
        avatar: <TeamBadge nombre={j.equipoNombre} color={j.equipoColor} size={20} />,
        marca: accion === "eliminar" && j.conHistorial ? <Badge tone="ambar">Con historial</Badge> : undefined,
      }))}
      afectados={afectados}
      deshabilitado={accion === "mover" && !destino}
      boton={TEXTO_MASIVA[accion].boton}
      peligro={accion === "eliminar"}
      quedan={conHistorial.map((j) => j.id)}
      campos={accion === "mover" && (
        <Field label="Equipo destino" htmlFor="masiva-equipo">
          <select id="masiva-equipo" name="equipoId" required value={destino} onChange={(e) => setDestino(e.target.value)} className={inputCls}>
            <option value="" disabled>Elige el equipo…</option>
            {equipos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
          </select>
        </Field>
      )}
      extra={<>
        <AvisoSinCambio n={sinCambio}
          estado={accion === "activar" ? (sinCambio === 1 ? "activo" : "activos") : accion === "desactivar" ? (sinCambio === 1 ? "inactivo" : "inactivos") : "en ese equipo"} />
        {accion === "desactivar" && (
          <p className="text-xs text-ink-500">Los jugadores inactivos no aparecen para capturar en las fichas; su historial se conserva.</p>
        )}
        {accion === "mover" && (
          <p className="text-xs text-ink-500">Los goles y tarjetas que ya tienen se quedan con el equipo con el que los hicieron.</p>
        )}
        {accion === "eliminar" && (
          <div className="text-sm space-y-1">
            {h > 0 && (
              <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                <Icono nombre="alerta" className="mr-1" />
                {h === n ? "Ninguno se puede eliminar" : `${h} no se eliminará${h === 1 ? "" : "n"}`}
                : tiene{h === 1 ? "" : "n"} goles o tarjetas capturadas. Desactíva{h === 1 ? "lo" : "los"} en su lugar.
              </p>
            )}
            {afectados > 0 && (
              <p className="text-red-600">Se eliminará{afectados === 1 ? "" : "n"} {afectados} jugador{afectados === 1 ? "" : "es"}. Esta acción no se puede deshacer.</p>
            )}
          </div>
        )}
      </>}
      onClose={onClose}
      onDone={onDone}
    />
  );
}
