"use client";
import { BarraFiltros, FiltroBuscar, FiltroSelect, FiltroVista } from "@/components/admin/Filtros";
import { useActionState, useEffect, useState, type ReactNode } from "react";
import {
  Badge, EmptyState, Field, FormError, FotoAvatar, inputCls, Modal, PageHeader, PrimaryButton, SubmitButton, TeamBadge,
} from "@/components/admin/ui";
import { Icono, TarjetaIcono } from "@/components/Icono";
import { IconNuevo } from "@/components/admin/icons";
import { fmtFechaMedia, plural } from "@/lib/format";
import {
  cancelarSolicitud, guardarCierre, publicarJugador, registrarDecision, retirarJugador, solicitarJugador, type ActionState,
} from "./actions";

interface Equipo { id: string; nombre: string; color: string; logoUrl: string | null }
export interface TransferibleRow {
  id: string; estado: "disponible" | "fichado"; nota: string;
  nombre: string; fotoUrl: string | null; posicion: string; edad: number | null; estatura: number | null; peso: number | null;
  equipo: Equipo; destino: Equipo | null;
  historial: { torneo: string; goles: number; amarillas: number; rojas: number }[];
  /** La liga o el equipo del jugador: ve las solicitudes y registra la decisión */
  decide: boolean;
  numSolicitudes: number;
  solicitudes: { id: string; equipo: Equipo; mensaje: string; estado: string }[];
  /** Estado de la solicitud de mi equipo, si la hay */
  miSolicitud: string | null;
}
type Accion = (prev: ActionState, formData: FormData) => Promise<ActionState>;
type Popup =
  | { tipo: "cierre" } | { tipo: "publicar" } | { tipo: "ficha"; id: string }
  | { tipo: "solicitar" | "retirar" | "cancelar"; id: string }
  | { tipo: "acepta" | "rechaza"; id: string; solicitudId: string };

const btn = "inline-flex items-center justify-center gap-1.5 rounded-lg border-2 px-3 py-2 text-sm font-bold transition-colors";
const btnPrincipal = `${btn} border-azul-600 bg-azul-600 text-white hover:bg-azul-800 hover:border-azul-800`;
const btnSecundario = `${btn} border-azul-600 text-azul-600 hover:bg-azul-600 hover:text-white`;
const btnSuave = `${btn} border-transparent bg-ink-100 text-ink-700 hover:bg-ink-200`;
const btnCancelar = "rounded-xl border border-ink-200 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50";
const plano = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function DraftClient({ cierre, abierto, hoy, miEquipo, transferibles, candidatos }: {
  cierre: string | null; abierto: boolean; hoy: string;
  /** Equipo del capitán; null = la liga */
  miEquipo: string | null;
  transferibles: TransferibleRow[];
  candidatos: { id: string; nombre: string; equipo: string }[];
}) {
  const esLiga = miEquipo == null;
  const [vista, setVista] = useState<"disponible" | "fichado">("disponible");
  const [texto, setTexto] = useState("");
  const [posicion, setPosicion] = useState("");
  const [popup, setPopup] = useState<Popup | null>(null);
  const cerrar = () => setPopup(null);

  const cuenta = (e: string) => transferibles.filter((x) => x.estado === e).length;
  const visibles = transferibles.filter((x) =>
    x.estado === vista && (!posicion || x.posicion === posicion) && plano(`${x.nombre} ${x.equipo.nombre}`).includes(plano(texto.trim())));
  const sel = popup && "id" in popup ? transferibles.find((x) => x.id === popup.id) : undefined;
  const solicitudSel = popup && "solicitudId" in popup ? sel?.solicitudes.find((s) => s.id === popup.solicitudId) : undefined;

  return (
    <div>
      <PageHeader title="Draft de jugadores" subtitle="Jugadores transferibles entre los equipos de la liga" wrap>
        {esLiga && (
          <button onClick={() => setPopup({ tipo: "cierre" })} className={btnSecundario}>
            <Icono nombre="reloj" /> {abierto ? "Fecha de cierre" : "Abrir el draft"}
          </button>
        )}
        {abierto && (
          <PrimaryButton onClick={() => setPopup({ tipo: "publicar" })}>
            <IconNuevo name="jugadores" /> Publicar jugador
          </PrimaryButton>
        )}
      </PageHeader>

      <p className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm mb-5 ${abierto ? "bg-lima-500/10 border-lima-500/40 text-ink-800" : "bg-ink-100 border-ink-200 text-ink-600"}`}>
        <Icono nombre="reloj" className="mt-0.5 shrink-0" />
        <span>
          {abierto
            ? <><strong>Draft abierto.</strong> Se publican y solicitan jugadores hasta el <strong>{fmtFechaMedia(cierre!)}</strong>, incluido.</>
            : <><strong>Draft cerrado{cierre ? ` desde el ${fmtFechaMedia(cierre)}` : ""}.</strong> {esLiga
                ? "Ábrelo con una fecha de cierre para que los equipos publiquen y soliciten jugadores."
                : "La liga define cuándo se abre."} {cuenta("disponible") > 0 && "Las decisiones pendientes todavía se pueden registrar."}</>}
        </span>
      </p>

      <BarraFiltros onLimpiar={texto || posicion ? () => { setTexto(""); setPosicion(""); } : null}>
        <FiltroVista valor={vista} onCambiar={setVista} opciones={[
          { value: "disponible", label: "Disponibles", cuenta: cuenta("disponible") },
          { value: "fichado", label: "Fichados", cuenta: cuenta("fichado") },
        ]} />
        <FiltroBuscar valor={texto} onCambiar={setTexto} placeholder="Jugador o equipo…" />
        <FiltroSelect etiqueta="Posición" todos="Todas las posiciones" ancho="sm" valor={posicion} onCambiar={setPosicion}
          opciones={["Portero", "Defensa", "Medio", "Delantero"].map((x) => ({ value: x, label: x }))} />
      </BarraFiltros>

      {visibles.length === 0 ? (
        <div className="bg-white rounded-xl border border-ink-200 shadow-sm">
          <EmptyState icon="draft" text={cuenta(vista) ? "Sin resultados para los filtros" : vista === "disponible" ? "Aún no hay jugadores en el draft" : "Aún no hay jugadores fichados"} />
        </div>
      ) : (
        <div className="grid md:grid-cols-2 2xl:grid-cols-3 gap-4 items-start">
          {visibles.map((x) => (
            <article key={x.id} className="bg-white rounded-xl border border-ink-200 shadow-sm p-4 flex flex-col gap-3">
              <button onClick={() => setPopup({ tipo: "ficha", id: x.id })} className="group flex items-center gap-4 text-left" aria-label={`Ver la ficha de ${x.nombre}`}>
                <FotoAvatar nombre={x.nombre} fotoUrl={x.fotoUrl} size={72} />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-ink-900 text-lg leading-tight group-hover:underline">{x.nombre}</span>
                  <span className="block text-sm text-ink-500">{x.posicion || "Sin posición"}</span>
                  <span className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-ink-700">
                    <TeamBadge nombre={x.equipo.nombre} color={x.equipo.color} logoUrl={x.equipo.logoUrl} size={20} /> {x.equipo.nombre}
                  </span>
                </span>
              </button>
              <Datos x={x} />
              {x.nota && <p className="text-sm text-ink-600 bg-ink-50 rounded-lg px-3 py-2 break-words">{x.nota}</p>}

              {x.estado === "fichado" ? (
                <p className="mt-auto flex items-center gap-2 pt-3 border-t border-ink-100 text-sm text-ink-700">
                  <Badge tone="lima">Fichado</Badge>
                  {x.destino && <><TeamBadge nombre={x.destino.nombre} color={x.destino.color} logoUrl={x.destino.logoUrl} size={22} /> <strong>{x.destino.nombre}</strong></>}
                </p>
              ) : x.decide ? (
                <div className="mt-auto pt-3 border-t border-ink-100 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-ink-900">{x.numSolicitudes ? plural(x.numSolicitudes, "solicitud", "solicitudes") : "Sin solicitudes"}</p>
                    <button onClick={() => setPopup({ tipo: "retirar", id: x.id })} className="text-xs font-semibold text-red-600 hover:text-red-700 py-1">Quitar del draft</button>
                  </div>
                  {x.solicitudes.map((s) => (
                    <div key={s.id} className="rounded-lg border border-ink-100 bg-ink-50 p-2.5">
                      <div className="flex items-center gap-2">
                        <TeamBadge nombre={s.equipo.nombre} color={s.equipo.color} logoUrl={s.equipo.logoUrl} size={24} />
                        <span className="min-w-0 flex-1 text-sm font-semibold text-ink-900">{s.equipo.nombre}</span>
                        {s.estado !== "pendiente" && <Badge tone="gris">No aceptó</Badge>}
                      </div>
                      {s.mensaje && <p className="mt-1 text-xs text-ink-600 break-words">{s.mensaje}</p>}
                      {s.estado === "pendiente" && (
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <button onClick={() => setPopup({ tipo: "acepta", id: x.id, solicitudId: s.id })} className={btnPrincipal}><Icono nombre="check" /> Aceptó</button>
                          <button onClick={() => setPopup({ tipo: "rechaza", id: x.id, solicitudId: s.id })} className={btnSuave}>No aceptó</button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-auto pt-3 border-t border-ink-100 flex items-center justify-between gap-2 min-h-14">
                  <span className="text-xs text-ink-500">{x.numSolicitudes ? plural(x.numSolicitudes, "solicitud", "solicitudes") : "Sin solicitudes"}</span>
                  {x.miSolicitud === "pendiente" ? (
                    <span className="flex items-center gap-3">
                      <Badge tone="ambar">Solicitado</Badge>
                      <button onClick={() => setPopup({ tipo: "cancelar", id: x.id })} className="text-sm font-semibold text-red-600 hover:text-red-700 py-1">Retirar</button>
                    </span>
                  ) : x.miSolicitud ? <Badge tone="gris">No aceptó</Badge>
                    : abierto && <button onClick={() => setPopup({ tipo: "solicitar", id: x.id })} className={btnPrincipal}>Solicitar</button>}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {popup?.tipo === "cierre" && <CierreModal cierre={cierre} abierto={abierto} hoy={hoy} onClose={cerrar} />}
      {popup?.tipo === "publicar" && (
        <AccionModal titulo="Publicar jugador en el draft" accion={publicarJugador} boton="Publicar" onClose={cerrar}>
          <Field label="Jugador" htmlFor="dr-jugador">
            <select id="dr-jugador" name="jugadorId" required defaultValue="" className={inputCls}>
              <option value="" disabled>Elige un jugador…</option>
              {esLiga
                ? [...new Set(candidatos.map((c) => c.equipo))].map((e) => (
                    <optgroup key={e} label={e}>
                      {candidatos.filter((c) => c.equipo === e).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                    </optgroup>
                  ))
                : candidatos.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </Field>
          <Field label="Nota (opcional)" htmlFor="dr-nota">
            <textarea id="dr-nota" name="nota" rows={2} maxLength={300} placeholder="Ej. Busca jugar los domingos" className={inputCls} />
          </Field>
          <p className="text-xs text-ink-500">
            Los demás equipos verán su foto, edad, estatura, peso, goles y tarjetas. Sigue jugando con su equipo hasta que se registre que aceptó una solicitud.
          </p>
        </AccionModal>
      )}
      {popup?.tipo === "ficha" && sel && <FichaModal x={sel} onClose={cerrar} />}
      {popup?.tipo === "solicitar" && sel && (
        <AccionModal titulo={`Solicitar a ${sel.nombre}`} accion={solicitarJugador} campos={{ id: sel.id }} boton="Enviar solicitud" onClose={cerrar}>
          <p className="text-sm text-ink-700">La solicitud le llega a <strong>{sel.equipo.nombre}</strong> y a la liga, que registran lo que decida el jugador.</p>
          <Field label="Mensaje (opcional)" htmlFor="dr-mensaje">
            <textarea id="dr-mensaje" name="mensaje" rows={2} maxLength={300} placeholder="Ej. Lo queremos como titular" className={inputCls} />
          </Field>
        </AccionModal>
      )}
      {popup?.tipo === "cancelar" && sel && (
        <AccionModal titulo="Retirar solicitud" accion={cancelarSolicitud} campos={{ id: sel.id }} boton="Retirar solicitud" onClose={cerrar}>
          <p className="text-sm text-ink-700">¿Retirar la solicitud de tu equipo por <strong>{sel.nombre}</strong>?</p>
        </AccionModal>
      )}
      {popup?.tipo === "retirar" && sel && (
        <AccionModal titulo="Quitar del draft" accion={retirarJugador} campos={{ id: sel.id }} boton="Quitar del draft" onClose={cerrar}>
          <p className="text-sm text-ink-700">
            <strong>{sel.nombre}</strong> dejará de aparecer en el draft y se queda en {sel.equipo.nombre}.
            {sel.numSolicitudes > 0 && ` Se avisará a los equipos que lo solicitaron (${sel.numSolicitudes}).`}
          </p>
        </AccionModal>
      )}
      {(popup?.tipo === "acepta" || popup?.tipo === "rechaza") && sel && solicitudSel && (
        <AccionModal
          titulo="Decisión del jugador" accion={registrarDecision} onClose={cerrar}
          campos={{ solicitudId: solicitudSel.id, decision: popup.tipo }}
          boton={popup.tipo === "acepta" ? "Registrar fichaje" : "Registrar que no aceptó"}
        >
          {popup.tipo === "acepta" ? (
            <p className="text-sm text-ink-700">
              <strong>{sel.nombre}</strong> aceptó jugar con <strong>{solicitudSel.equipo.nombre}</strong>. Al registrarlo cambia de equipo en ese
              momento; sus goles y tarjetas anteriores se conservan y las demás solicitudes se cierran.
            </p>
          ) : (
            <p className="text-sm text-ink-700"><strong>{sel.nombre}</strong> no aceptó la solicitud de <strong>{solicitudSel.equipo.nombre}</strong>. Sigue disponible para los demás equipos.</p>
          )}
        </AccionModal>
      )}
    </div>
  );
}

const total = (x: TransferibleRow, k: "goles" | "amarillas" | "rojas") => x.historial.reduce((a, h) => a + h[k], 0);

/** Edad, medidas y estadísticas en un renglón. */
function Datos({ x }: { x: TransferibleRow }) {
  const celdas: [ReactNode, ReactNode][] = [
    ["Edad", x.edad ?? "—"], ["Estatura", x.estatura ? `${(x.estatura / 100).toFixed(2)} m` : "—"], ["Peso", x.peso ? `${x.peso} kg` : "—"],
    [<Icono key="g" nombre="balon" titulo="Goles" />, total(x, "goles")],
    [<TarjetaIcono key="a" tipo="amarilla" />, total(x, "amarillas")],
    [<TarjetaIcono key="r" tipo="roja" />, total(x, "rojas")],
  ];
  return (
    <dl className="grid grid-cols-[1fr_1.2fr_1fr_.7fr_.7fr_.7fr] gap-1 text-center">
      {celdas.map(([k, v], i) => (
        <div key={i} className="bg-ink-50 rounded-lg py-1.5">
          <dt className="text-[11px] text-ink-500 h-4 flex items-center justify-center">{k}</dt>
          <dd className="text-sm font-bold text-ink-900 whitespace-nowrap">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function FichaModal({ x, onClose }: { x: TransferibleRow; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title="Ficha del jugador">
      <div className="flex flex-col items-center text-center gap-1 mb-4">
        <FotoAvatar nombre={x.nombre} fotoUrl={x.fotoUrl} size={128} />
        <p className="brand-title text-2xl text-ink-900 mt-2">{x.nombre}</p>
        <p className="text-sm text-ink-500">{x.posicion || "Sin posición"} · {x.equipo.nombre}</p>
        <Badge tone={x.estado === "fichado" ? "lima" : "azul"}>{x.estado === "fichado" ? `Fichado${x.destino ? ` por ${x.destino.nombre}` : ""}` : "Disponible"}</Badge>
      </div>
      <Datos x={x} />
      {x.nota && <p className="mt-3 text-sm text-ink-600 bg-ink-50 rounded-lg px-3 py-2 break-words">{x.nota}</p>}
      <h4 className="font-bold text-ink-900 mt-5 mb-2">Por torneo</h4>
      {x.historial.length === 0 ? <p className="text-sm text-ink-500">Sin goles ni tarjetas registradas en la liga</p> : (
        <table className="w-full text-sm">
          <thead><tr className="text-xs text-ink-500 border-b border-ink-100">
            <th className="py-2 text-left font-semibold">Torneo</th><th className="px-2 font-semibold">Goles</th>
            <th className="px-2"><TarjetaIcono tipo="amarilla" /></th><th className="px-2"><TarjetaIcono tipo="roja" /></th>
          </tr></thead>
          <tbody className="divide-y divide-ink-100">
            {x.historial.map((h, i) => (
              <tr key={i}><td className="py-2 font-semibold text-ink-900">{h.torneo}</td>
                <td className="text-center">{h.goles}</td><td className="text-center">{h.amarillas}</td><td className="text-center">{h.rojas}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}

/** Ventana con un formulario de una sola acción: muestra su error y se cierra al terminar. */
function AccionModal({ titulo, accion, campos = {}, boton, children, onClose }: {
  titulo: string; accion: Accion; campos?: Record<string, string>; boton: string; children: ReactNode; onClose: () => void;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(accion, {});
  useEffect(() => { if (state.ok) onClose(); }, [state, onClose]);
  return (
    <Modal open onClose={onClose} title={titulo}>
      <form action={formAction} className="space-y-4">
        {Object.entries(campos).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        {children}
        <FormError error={state.error} />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={btnCancelar}>Cancelar</button>
          <SubmitButton>{boton}</SubmitButton>
        </div>
      </form>
    </Modal>
  );
}

function CierreModal({ cierre, abierto, hoy, onClose }: { cierre: string | null; abierto: boolean; hoy: string; onClose: () => void }) {
  const [state, formAction] = useActionState<ActionState, FormData>(guardarCierre, {});
  useEffect(() => { if (state.ok) onClose(); }, [state, onClose]);
  return (
    <Modal open onClose={onClose} title={abierto ? "Fecha de cierre del draft" : "Abrir el draft"}>
      <form action={formAction} className="space-y-4">
        <Field label="Último día para publicar y solicitar" htmlFor="dr-cierre">
          <input id="dr-cierre" name="fechaCierre" type="date" min={hoy} defaultValue={abierto ? cierre! : ""} className={inputCls} />
        </Field>
        <p className="text-xs text-ink-500">
          {abierto ? "Puedes adelantar o ampliar la fecha cuando quieras." : "Al abrirlo se avisa a todos los equipos de la liga."} Después del cierre ya no hay
          publicaciones ni solicitudes nuevas, pero sí se pueden registrar las decisiones pendientes.
        </p>
        <FormError error={state.error} />
        <div className="flex flex-wrap justify-end gap-2">
          {abierto && (
            <button type="submit" name="cerrar" value="1" className="mr-auto rounded-xl bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-100">
              Cerrar ahora
            </button>
          )}
          <button type="button" onClick={onClose} className={btnCancelar}>Cancelar</button>
          <SubmitButton>{abierto ? "Guardar fecha" : "Abrir draft"}</SubmitButton>
        </div>
      </form>
    </Modal>
  );
}
