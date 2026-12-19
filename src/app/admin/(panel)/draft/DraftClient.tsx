"use client";
import { BarraFiltros, FiltroBuscar, FiltroSelect, FiltroVista } from "@/components/admin/Filtros";
import { useActionState, useEffect, useState, type ReactNode } from "react";
import {
  Badge, EmptyState, Field, FormError, FotoAvatar, inputCls, Modal, PageHeader, PrimaryButton, SubmitButton, TeamBadge,
} from "@/components/admin/ui";
import { Icono, TarjetaIcono } from "@/components/Icono";
import { IconNuevo } from "@/components/admin/icons";
import { fmtFechaMedia, plural } from "@/lib/format";
import { POSICIONES } from "@/lib/posiciones";
import {
  cancelarSolicitud, editarBusqueda, editarPublicacion, guardarCierre, publicarBusqueda, publicarJugador, quitarBusqueda, quitarSugerencia,
  registrarDecision, retirarJugador, solicitarJugador, sugerirJugador, type ActionState,
} from "./actions";

interface Equipo { id: string; nombre: string; color: string; logoUrl: string | null }
export interface TransferibleRow {
  id: string; estado: "disponible" | "fichado"; nota: string;
  /** Solo si juega de portero en su equipo; capturados al publicarlo */
  golesRecibidos: number | null;
  nombre: string; fotoUrl: string | null; /** Registrada hoy */ posicion: string; /** En la que quiere jugar (o la registrada, si se publicó sin elegirla) */ busca: string; buscaElegida: string; edad: number | null; estatura: number | null; peso: number | null;
  equipo: Equipo; destino: Equipo | null;
  historial: { torneo: string; goles: number; amarillas: number; rojas: number }[];
  /** La liga o el equipo del jugador: ve las solicitudes y registra la decisión */
  decide: boolean;
  numSolicitudes: number;
  solicitudes: { id: string; equipo: Equipo; mensaje: string; estado: string }[];
  /** Estado de la solicitud de mi equipo, si la hay */
  miSolicitud: string | null;
}
interface Candidato { id: string; nombre: string; equipo: string; equipoId: string; posicion: string }
/** Goles que ha recibido un equipo en sus partidos terminados */
interface Recibidos { equipoId: string; partidos: number; goles: number }
/** Solicitud abierta: un equipo busca jugador para una posición */
interface Busqueda { id: string; posicion: string; nota: string; equipo: Equipo; /** Su equipo o la liga */ edita: boolean;
  numSugeridos: number; /** Los que este usuario puede ver */ sugeridos: { id: string; transferibleId: string }[];
}
type Accion = (prev: ActionState, formData: FormData) => Promise<ActionState>;
type Popup =
  | { tipo: "cierre" } | { tipo: "publicar" } | { tipo: "ficha"; id: string }
  | { tipo: "solicitar" | "editar" | "retirar" | "cancelar"; id: string }
  | { tipo: "busqueda" } | { tipo: "busqueda-editar" | "busqueda-quitar" | "sugerir" | "sugerencia-quitar"; id: string }
  | { tipo: "acepta" | "rechaza"; id: string; solicitudId: string };

const btn = "inline-flex items-center justify-center gap-1.5 rounded-lg border-2 px-3 py-2 text-sm font-bold transition-colors";
const btnPrincipal = `${btn} border-azul-600 bg-azul-600 text-white hover:bg-azul-800 hover:border-azul-800`;
const btnSecundario = `${btn} border-azul-600 text-azul-600 hover:bg-azul-600 hover:text-white`;
const btnSuave = `${btn} border-transparent bg-ink-100 text-ink-700 hover:bg-ink-200`;
const btnEditar = "rounded-lg bg-azul-600/10 px-3 py-2 text-xs font-bold text-azul-600 hover:bg-azul-600/20";
const btnQuitar = "rounded-lg bg-red-50 px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-100";
const btnCancelar = "rounded-xl border border-ink-200 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50";
const plano = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function DraftClient({ cierre, abierto, hoy, miEquipo, transferibles, candidatos, recibidos, busquedas }: {
  cierre: string | null; abierto: boolean; hoy: string;
  /** Equipo del capitán; null = la liga */
  miEquipo: string | null;
  transferibles: TransferibleRow[];
  candidatos: Candidato[];
  recibidos: Recibidos[];
  busquedas: Busqueda[];
}) {
  const esLiga = miEquipo == null;
  const [vista, setVista] = useState<"disponible" | "fichado">("disponible");
  const [texto, setTexto] = useState("");
  const [posicion, setPosicion] = useState("");
  const [popup, setPopup] = useState<Popup | null>(null);
  const cerrar = () => setPopup(null);

  const cuenta = (e: string) => transferibles.filter((x) => x.estado === e).length;
  const visibles = transferibles.filter((x) =>
    x.estado === vista && (!posicion || x.busca === posicion) && plano(`${x.nombre} ${x.equipo.nombre}`).includes(plano(texto.trim())));
  const sel = popup && "id" in popup ? transferibles.find((x) => x.id === popup.id) : undefined;
  const busquedaSel = popup && "id" in popup ? busquedas.find((b) => b.id === popup.id) : undefined;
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

      <section aria-labelledby="dr-abiertas" className="mb-8">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h3 id="dr-abiertas" className="brand-title text-lg text-ink-900">Solicitudes abiertas{busquedas.length > 0 && ` (${busquedas.length})`}</h3>
            <p className="text-xs text-ink-500">Posiciones que buscan los equipos. Las ven la liga y todos los capitanes.</p>
          </div>
          {abierto && miEquipo && (
            <button onClick={() => setPopup({ tipo: "busqueda" })} className={btnSecundario}><Icono nombre="mas" /> Publicar solicitud</button>
          )}
        </div>
        {busquedas.length === 0 ? (
          <p className="bg-white rounded-xl border border-ink-200 px-4 py-5 text-sm text-ink-500 text-center">Ningún equipo tiene solicitudes abiertas</p>
        ) : (
          <div className="grid md:grid-cols-2 2xl:grid-cols-3 gap-4">
            {busquedas.map((b) => (
              <article key={b.id} className="bg-white rounded-xl border border-ink-200 shadow-sm p-4 flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <TeamBadge nombre={b.equipo.nombre} color={b.equipo.color} logoUrl={b.equipo.logoUrl} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-ink-900 leading-tight">Solicita {b.posicion.toLowerCase()}</span>
                    <span className="block text-sm text-ink-600 break-words">{b.equipo.nombre}</span>
                  </span>
                </div>
                {b.nota && <p className="text-sm text-ink-600 bg-ink-50 rounded-lg px-3 py-2 break-words">{b.nota}</p>}
                {b.sugeridos.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-ink-700">Jugadores sugeridos</p>
                    {b.sugeridos.map((s) => {
                      const x = transferibles.find((y) => y.id === s.transferibleId);
                      return x && (
                        <div key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-ink-100 bg-ink-50 p-2.5">
                          <button onClick={() => setPopup({ tipo: "ficha", id: x.id })} aria-label={`Ver la ficha de ${x.nombre}`} className="group flex flex-1 min-w-40 items-center gap-2.5 text-left">
                            <FotoAvatar nombre={x.nombre} fotoUrl={x.fotoUrl} size={36} />
                            <span className="min-w-0">
                              <span className="block text-sm font-bold text-ink-900 leading-tight group-hover:underline">{x.nombre}</span>
                              <span className="block text-xs text-ink-500">{x.equipo.nombre}</span>
                            </span>
                          </button>
                          <span className="flex items-center gap-2 ml-auto">
                            {b.equipo.id === miEquipo && (x.miSolicitud === "pendiente" ? <Badge tone="ambar">Solicitado</Badge>
                              : x.miSolicitud ? <Badge tone="gris">No aceptó</Badge>
                              : abierto && <button onClick={() => setPopup({ tipo: "solicitar", id: x.id })} className="rounded-lg bg-azul-600 px-3 py-2 text-xs font-bold text-white hover:bg-azul-800">Solicitar</button>)}
                            <button onClick={() => setPopup({ tipo: "sugerencia-quitar", id: s.id })} aria-label={`Quitar la sugerencia de ${x.nombre}`} title="Quitar sugerencia"
                              className="grid place-items-center w-8 h-8 rounded-lg text-ink-500 hover:bg-red-50 hover:text-red-600"><Icono nombre="cerrar" /></button>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
                {b.numSugeridos > b.sugeridos.length && (
                  <p className="text-xs text-ink-500">{plural(b.numSugeridos, "jugador sugerido", "jugadores sugeridos")} en total</p>
                )}
                {(b.edita || abierto) && (
                  <div className="mt-auto flex flex-wrap justify-end gap-2">
                    {abierto && b.equipo.id !== miEquipo && (
                      <button onClick={() => setPopup({ tipo: "sugerir", id: b.id })} className="rounded-lg bg-azul-600 px-3 py-2 text-xs font-bold text-white hover:bg-azul-800">Sugerir jugador</button>
                    )}
                    {b.edita && <>
                    <button onClick={() => setPopup({ tipo: "busqueda-editar", id: b.id })} className={btnEditar}>Editar</button>
                    <button onClick={() => setPopup({ tipo: "busqueda-quitar", id: b.id })} className={btnQuitar}>Quitar</button>
                    </>}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <h3 className="brand-title text-lg text-ink-900 mb-3">Jugadores en el draft</h3>
      <BarraFiltros onLimpiar={texto || posicion ? () => { setTexto(""); setPosicion(""); } : null}>
        <FiltroVista valor={vista} onCambiar={setVista} opciones={[
          { value: "disponible", label: "Disponibles", cuenta: cuenta("disponible") },
          { value: "fichado", label: "Fichados", cuenta: cuenta("fichado") },
        ]} />
        <FiltroBuscar valor={texto} onCambiar={setTexto} placeholder="Jugador o equipo…" />
        <FiltroSelect etiqueta="Posición" todos="Todas las posiciones" valor={posicion} onCambiar={setPosicion}
          opciones={POSICIONES.map((x) => ({ value: x, label: x }))} />
      </BarraFiltros>

      {visibles.length === 0 ? (
        <div className="bg-white rounded-xl border border-ink-200 shadow-sm">
          <EmptyState icon="draft" text={cuenta(vista) ? "Sin resultados para los filtros" : vista === "disponible" ? "Aún no hay jugadores en el draft" : "Aún no hay jugadores fichados"} />
        </div>
      ) : (
        <div className="grid md:grid-cols-2 2xl:grid-cols-3 gap-4">
          {visibles.map((x) => (
            <article key={x.id} className="bg-white rounded-xl border border-ink-200 shadow-sm p-4 flex flex-col gap-3">
              <button onClick={() => setPopup({ tipo: "ficha", id: x.id })} className="group flex items-center gap-4 text-left" aria-label={`Ver la ficha de ${x.nombre}`}>
                <FotoAvatar nombre={x.nombre} fotoUrl={x.fotoUrl} size={72} />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-ink-900 text-lg leading-tight group-hover:underline">{x.nombre}</span>
                  <span className="block text-sm text-ink-500"><Posicion x={x} /></span>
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
                    <span className="flex items-center gap-2">
                      <button onClick={() => setPopup({ tipo: "editar", id: x.id })} aria-label={`Editar la publicación de ${x.nombre}`}
                        className={btnEditar}>Editar</button>
                      <button onClick={() => setPopup({ tipo: "retirar", id: x.id })}
                        className={btnQuitar}>Quitar del draft</button>
                    </span>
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
          <ElegirJugador esLiga={esLiga} candidatos={candidatos} recibidos={recibidos} />
          <p className="text-xs text-ink-500">
            Los demás equipos verán la posición que busca, su foto, edad, estatura, peso, goles y tarjetas (y goles recibidos, si juega de portero). Sigue jugando con su equipo hasta que se registre que aceptó una solicitud.
          </p>
        </AccionModal>
      )}
      {popup?.tipo === "busqueda" && (
        <AccionModal titulo="Publicar solicitud" accion={publicarBusqueda} boton="Publicar solicitud" onClose={cerrar}>
          <CamposBusqueda />
          <p className="text-xs text-ink-500">La verán la liga y todos los capitanes en Solicitudes abiertas, hasta que la quites.</p>
        </AccionModal>
      )}
      {popup?.tipo === "busqueda-editar" && busquedaSel && (
        <AccionModal titulo="Editar solicitud" accion={editarBusqueda} campos={{ id: busquedaSel.id }} boton="Guardar cambios" onClose={cerrar}>
          <p className="text-sm text-ink-700">Equipo: <strong className="text-ink-900">{busquedaSel.equipo.nombre}</strong></p>
          <CamposBusqueda inicial={busquedaSel} />
        </AccionModal>
      )}
      {popup?.tipo === "busqueda-quitar" && busquedaSel && (
        <AccionModal titulo="Quitar solicitud" accion={quitarBusqueda} campos={{ id: busquedaSel.id }} boton="Quitar solicitud" onClose={cerrar}>
          <p className="text-sm text-ink-700"><strong>{busquedaSel.equipo.nombre}</strong> dejará de solicitar <strong>{busquedaSel.posicion.toLowerCase()}</strong> en el draft.
            {busquedaSel.numSugeridos > 0 && " Los jugadores sugeridos siguen publicados en el draft."}</p>
        </AccionModal>
      )}
      {popup?.tipo === "sugerir" && busquedaSel && (
        <AccionModal titulo="Sugerir jugador" accion={sugerirJugador} campos={{ id: busquedaSel.id }} boton="Sugerir" onClose={cerrar}>
          <p className="text-sm text-ink-700"><strong className="text-ink-900">{busquedaSel.equipo.nombre}</strong> solicita <strong className="text-ink-900">{busquedaSel.posicion.toLowerCase()}</strong>.</p>
          <ElegirSugerido busqueda={busquedaSel} esLiga={esLiga} recibidos={recibidos}
            candidatos={candidatos.filter((c) => c.equipoId !== busquedaSel.equipo.id)}
            publicados={transferibles.filter((x) => x.estado === "disponible" && x.decide && x.equipo.id !== busquedaSel.equipo.id && !busquedaSel.sugeridos.some((s) => s.transferibleId === x.id))} />
          <p className="text-xs text-ink-500">
            El jugador queda publicado en el draft y lo ven todos los equipos. Si a {busquedaSel.equipo.nombre} le interesa, lo solicita; cambia de equipo solo cuando se registre que aceptó.
          </p>
        </AccionModal>
      )}
      {popup?.tipo === "sugerencia-quitar" && (
        <AccionModal titulo="Quitar sugerencia" accion={quitarSugerencia} campos={{ id: popup.id }} boton="Quitar sugerencia" onClose={cerrar}>
          <p className="text-sm text-ink-700">El jugador deja de aparecer en esta solicitud, pero sigue publicado en el draft.</p>
        </AccionModal>
      )}
      {popup?.tipo === "editar" && sel && (
        <AccionModal titulo="Editar publicación" accion={editarPublicacion} campos={{ id: sel.id }} boton="Guardar cambios" onClose={cerrar}>
          <p className="flex items-center gap-2 text-sm text-ink-700">
            <TeamBadge nombre={sel.equipo.nombre} color={sel.equipo.color} logoUrl={sel.equipo.logoUrl} size={24} />
            <span><strong className="text-ink-900">{sel.nombre}</strong> · {sel.equipo.nombre}</span>
          </p>
          <CamposPublicacion registrada={sel.posicion} equipo={sel.equipo} recibidos={recibidos}
            inicial={{ posicion: sel.buscaElegida, golesRecibidos: sel.golesRecibidos, nota: sel.nota }} />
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

/** Posición que busca el equipo y nota: al publicar y al editar. */
function CamposBusqueda({ inicial }: { inicial?: { posicion: string; nota: string } }) {
  return (
    <>
      <Field label="¿Qué posición buscas?" htmlFor="db-posicion">
        <select id="db-posicion" name="posicion" required defaultValue={inicial?.posicion ?? ""} className={inputCls}>
          <option value="" disabled>Elige la posición…</option>
          {POSICIONES.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </Field>
      <Field label="Nota (opcional)" htmlFor="db-nota">
        <textarea id="db-nota" name="nota" rows={2} maxLength={300} defaultValue={inicial?.nota} placeholder="Ej. Para jugar los domingos por la mañana" className={inputCls} />
      </Field>
    </>
  );
}

/** Jugador a publicar y los datos de su publicación. */
function ElegirJugador({ esLiga, candidatos, recibidos }: { esLiga: boolean; candidatos: Candidato[]; recibidos: Recibidos[] }) {
  const [id, setId] = useState("");
  const sel = candidatos.find((c) => c.id === id);
  return (
    <>
      <Field label="Jugador" htmlFor="dr-jugador">
        <select id="dr-jugador" name="jugadorId" required value={id} onChange={(e) => setId(e.target.value)} className={inputCls}>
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
      {sel && <CamposPublicacion key={sel.id} registrada={sel.posicion} equipo={{ id: sel.equipoId, nombre: sel.equipo }} recibidos={recibidos} />}
    </>
  );
}

/** Jugador a sugerir: uno que ya está en el draft, u otro que se publica en ese momento para la posición buscada. */
function ElegirSugerido({ busqueda, esLiga, candidatos, publicados, recibidos }: {
  busqueda: Busqueda; esLiga: boolean; candidatos: Candidato[]; publicados: TransferibleRow[]; recibidos: Recibidos[];
}) {
  const [id, setId] = useState("");
  const nuevo = candidatos.find((c) => c.id === id);
  const publicado = publicados.find((x) => x.id === id);
  if (!candidatos.length && !publicados.length) return <p className="text-sm text-ink-500">No hay jugadores que se puedan sugerir.</p>;
  return (
    <>
      <Field label="Jugador" htmlFor="ds-jugador">
        <select id="ds-jugador" required value={id} onChange={(e) => setId(e.target.value)} className={inputCls}>
          <option value="" disabled>Elige un jugador…</option>
          {publicados.length > 0 && (
            <optgroup label="Ya están en el draft">
              {publicados.map((x) => <option key={x.id} value={x.id}>{x.nombre}{esLiga ? ` · ${x.equipo.nombre}` : ""}</option>)}
            </optgroup>
          )}
          {[...new Set(candidatos.map((c) => c.equipo))].map((e) => (
            <optgroup key={e} label={e}>
              {candidatos.filter((c) => c.equipo === e).map((c) => <option key={c.id} value={c.id}>{c.nombre}{c.posicion ? ` · ${c.posicion}` : ""}</option>)}
            </optgroup>
          ))}
        </select>
      </Field>
      {publicado && <input type="hidden" name="transferibleId" value={publicado.id} />}
      {publicado && <p className="text-sm text-ink-600"><Posicion x={publicado} /></p>}
      {nuevo && <input type="hidden" name="jugadorId" value={nuevo.id} />}
      {nuevo && (
        <CamposPublicacion key={nuevo.id} fija={busqueda.posicion} registrada={nuevo.posicion} recibidos={recibidos}
          equipo={{ id: nuevo.equipoId, nombre: nuevo.equipo }} />
      )}
    </>
  );
}

/** Posición que busca, goles recibidos (solo si ya es portero en su equipo) y nota: al publicar y al editar. */
function CamposPublicacion({ registrada, equipo, recibidos, inicial, fija }: {
  registrada: string; equipo: { id: string; nombre: string }; recibidos: Recibidos[];
  inicial?: { posicion: string; golesRecibidos: number | null; nota: string };
  /** Al sugerir: la posición que pide la solicitud */
  fija?: string;
}) {
  const [posicion, setPosicion] = useState(fija ?? inicial?.posicion ?? "");
  const [juega, setJuega] = useState<"si" | "no" | null>(
    inicial?.posicion !== "Portero" ? null : inicial.golesRecibidos != null ? "si" : "no");
  const ref = recibidos.find((r) => r.equipoId === equipo.id);
  return (
    <>
      {fija ? <input type="hidden" name="posicion" value={fija} /> : <Field label="¿En qué posición quiere jugar?" htmlFor="dr-posicion">
        <select id="dr-posicion" name="posicion" required value={posicion} onChange={(e) => { setPosicion(e.target.value); setJuega(null); }} className={inputCls}>
          <option value="" disabled>Elige la posición…</option>
          {POSICIONES.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <p className="mt-1.5 text-xs text-ink-500">
          {registrada ? <>Hoy está registrado como <strong>{registrada}</strong>. Puede buscar otra posición; la registrada no cambia.</> : "Hoy no tiene posición registrada."}
        </p>
      </Field>}
      {posicion === "Portero" && (
        <fieldset>
          <legend className="block text-sm font-semibold text-ink-700 mb-1.5">¿Juega de portero en su equipo?</legend>
          <div className="grid grid-cols-2 gap-2">
            {([["si", "Sí"], ["no", "No, juega en otra posición"]] as const).map(([v, texto]) => (
              <label key={v} className="flex items-center gap-2 rounded-xl border border-ink-200 px-3 py-2.5 text-sm font-semibold text-ink-800 cursor-pointer hover:border-azul-400 has-checked:border-azul-600 has-checked:bg-azul-600/5">
                <input type="radio" name="juegaPortero" value={v} required checked={juega === v} onChange={() => setJuega(v)} className="w-4 h-4 shrink-0 accent-azul-600" />
                {texto}
              </label>
            ))}
          </div>
          {juega === "no" && <p className="mt-1.5 text-xs text-ink-500">No se mostrarán goles recibidos, porque no son suyos.</p>}
        </fieldset>
      )}
      {posicion === "Portero" && juega === "si" && (
        <Field label="Goles recibidos" htmlFor="dr-recibidos">
          <input id="dr-recibidos" name="golesRecibidos" type="number" inputMode="numeric" min={0} max={999} step={1} required
            defaultValue={inicial?.golesRecibidos ?? ""} placeholder="Ej. 12" aria-describedby="dr-recibidos-ayuda" className={inputCls} />
          <p id="dr-recibidos-ayuda" className="mt-1.5 text-xs text-ink-500">
            Solo los que le metieron a él.{" "}
            {ref ? <>Como referencia, {equipo.nombre} ha recibido <strong>{plural(ref.goles, "gol", "goles")}</strong> en {plural(ref.partidos, "partido")}, con todos sus porteros.</>
              : <>{equipo.nombre} aún no tiene partidos terminados.</>}
          </p>
        </Field>
      )}
      <Field label="Nota (opcional)" htmlFor="dr-nota">
        <textarea id="dr-nota" name="nota" rows={2} maxLength={300} defaultValue={inicial?.nota} placeholder="Ej. Busca jugar los domingos" className={inputCls} />
      </Field>
    </>
  );
}

/** Posición que busca y, si es distinta, la registrada. */
function Posicion({ x }: { x: TransferibleRow }) {
  if (!x.busca) return <>Sin posición</>;
  return <>Busca jugar de <strong className="text-ink-900">{x.busca}</strong>{x.posicion && x.posicion !== x.busca && ` (hoy es ${x.posicion})`}</>;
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
      {x.golesRecibidos != null && (
        <div className="col-span-full bg-ink-50 rounded-lg px-3 py-1.5 flex items-center justify-between gap-2">
          <dt className="text-xs text-ink-500">Goles recibidos como portero</dt>
          <dd className="text-sm font-bold text-ink-900">{x.golesRecibidos}</dd>
        </div>
      )}
    </dl>
  );
}

function FichaModal({ x, onClose }: { x: TransferibleRow; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title="Ficha del jugador">
      <div className="flex flex-col items-center text-center gap-1 mb-4">
        <FotoAvatar nombre={x.nombre} fotoUrl={x.fotoUrl} size={128} />
        <p className="brand-title text-2xl text-ink-900 mt-2">{x.nombre}</p>
        <p className="text-sm text-ink-500"><Posicion x={x} /> · {x.equipo.nombre}</p>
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
      {/* React reinicia el formulario aunque haya error: se conserva lo capturado */}
      <form action={formAction} onReset={(e) => e.preventDefault()} className="space-y-4">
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
