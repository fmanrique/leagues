"use client";
import { useActionState, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import CuadroEliminatoria from "@/components/CuadroEliminatoria";
import { Field, FormError, inputCls, Modal, SubmitButton, toggleCls } from "@/components/admin/ui";
import { Icono } from "@/components/Icono";
import {
  armarCruces, barajar, clasificados, crucesDe, cruzarDirecta, firmaLlaves, intercambio, llaveDesdeCruces, MAX_DIRECTA,
  nombreRonda, opcionesCruce, ordenActual, podio, reacomodar, rondasDe, type Clasificable, type EquipoLlave, type Llave, type Lugar,
} from "@/lib/eliminatoria";
import { plural } from "@/lib/format";
import { armarEliminatoria, armarLlaveDirecta, cambiarCruces, deshacerEliminatoria, programarLlave, type ActionState } from "./actions";

interface Opcion { id: string; nombre: string }
interface Props {
  torneoId: string; enCurso: boolean; terminado: boolean; conGrupos: boolean;
  /** Torneo de eliminación directa: sus equipos y el sorteo con el que arranca */
  directa: { equipos: EquipoLlave[]; sorteo: (string | null)[] } | null;
  tabla: (Clasificable & { nombre: string })[];
  /** Partidos de grupos sin capturar / ya jugados */
  pendientes: number; jugados: number;
  fechaSugerida: string; llaves: Llave[]; desfasada: boolean;
  canchas: Opcion[]; arbitros: Opcion[];
}
const aviso = "rounded-xl border px-4 py-3 text-sm mb-5";

export default function EliminatoriaClient(props: Props) {
  if (props.llaves.length) return <Armada {...props} />;
  if (props.directa) return <PorArmarDirecta {...props} directa={props.directa} />;
  if (!props.conGrupos) {
    return <p className={`${aviso} bg-ink-100 border-ink-200 text-ink-700`}>La eliminatoria sale de los clasificados de cada grupo. Este torneo no tiene fase de grupos.</p>;
  }
  return <PorArmar {...props} />;
}

/**
 * React reinicia el formulario al terminar la acción, aunque haya error, y
 * los selectores volverían a su primera opción: se conserva lo elegido.
 */
const sinReinicio = (e: { preventDefault: () => void }) => e.preventDefault();

const lugarDe = (clave: string): Lugar => {
  const [ronda, orden, lado] = clave.split("|");
  return { ronda, orden: Number(orden), lado } as Lugar;
};

/** Eliminación directa: sorteo, cruces de todas las rondas y crear la llave. */
function PorArmarDirecta({ torneoId, terminado, fechaSugerida, directa: { equipos, sorteo } }: Props & { directa: NonNullable<Props["directa"]> }) {
  const [cruces, setCruces] = useState(sorteo);
  const [tercer, setTercer] = useState(true);
  const [fecha, setFecha] = useState(fechaSugerida);
  const [state, formAction] = useActionState<ActionState, FormData>(armarLlaveDirecta, {});
  const porId = useMemo(() => new Map(equipos.map((e) => [e.id, e])), [equipos]);
  const llaves = useMemo(() => llaveDesdeCruces(cruces, porId, tercer), [cruces, porId, tercer]);
  const editar = <Link href={`/admin/torneos/${torneoId}/editar`} className="font-semibold text-azul-600 hover:underline">Editar torneo</Link>;

  const rondas = rondasDe(equipos.length);
  if (terminado || !rondas) {
    return (
      <p className={`${aviso} bg-amber-50 border-amber-200 text-amber-800`}>
        <Icono nombre="alerta" className="mr-1.5" />
        {terminado ? "El torneo ya terminó y no tiene llave."
          : <>La llave necesita de 2 a {MAX_DIRECTA} equipos y el torneo tiene {equipos.length}. Agrégalos en {editar}.</>}
      </p>
    );
  }
  const directos = cruces.filter((x) => x == null).length;
  const intercambiar = (a: string, b: string) => {
    const nueva = reacomodar(llaves, intercambio(llaves, lugarDe(a), lugarDe(b)));
    if (typeof nueva !== "string") setCruces(crucesDe(nueva));
  };
  return (
    <form action={formAction} onReset={sinReinicio} className="space-y-5">
      <input type="hidden" name="torneoId" value={torneoId} />
      <input type="hidden" name="cruces" value={JSON.stringify(cruces)} />
      <section className="bg-white rounded-2xl border border-ink-200 shadow-sm p-5 md:p-6">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <Field label="Empieza a partir del" htmlFor="ld-fecha" className="w-full sm:w-56">
            <input id="ld-fecha" name="fechaInicio" type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} className={inputCls} />
          </Field>
          {equipos.length >= 4 && (
            <label className="flex items-center gap-2 h-11 text-sm font-semibold text-ink-800">
              <input role="switch" type="checkbox" name="tercerLugar" checked={tercer} onChange={(e) => setTercer(e.target.checked)} className={toggleCls} />
              Partido por el tercer lugar
            </label>
          )}
        </div>
        <p className="text-xs text-ink-500 mt-3">
          {equipos.length} equipos, desde {nombreRonda(rondas[0].ronda).toLowerCase()}. Una ronda por semana, con los días, horarios, canchas y árbitros del torneo.
          {directos > 0 && ` Como no completan la llave, ${directos === 1 ? "1 equipo pasa directo" : `${directos} equipos pasan directo`} a ${nombreRonda(rondas[1].ronda).toLowerCase()}.`}
        </p>
      </section>
      <section className="bg-white rounded-2xl border border-ink-200 shadow-sm p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
          <div className="flex-1 min-w-60">
            <h3 className="brand-title text-lg text-ink-900">Llave de juegos</h3>
            <p className="text-xs text-ink-500 mt-0.5">{TEXTO_CAMBIO}</p>
          </div>
          <button type="button" onClick={() => setCruces(cruzarDirecta(barajar(equipos.map((e) => e.id))))}
            className="inline-flex items-center gap-1.5 rounded-xl border border-ink-200 bg-white px-4 py-2.5 text-sm font-semibold text-azul-600 hover:bg-azul-600/5">
            <Icono nombre="recargar" /> Sortear de nuevo
          </button>
        </div>
        <CuadroEliminatoria llaves={llaves} onIntercambiar={intercambiar} />
      </section>
      <FormError error={state.error} />
      {state.error && <p className="text-sm text-ink-600">Los horarios, canchas, días y equipos se cambian en {editar}.</p>}
      <div className="flex flex-wrap justify-end items-center gap-3">
        <p className="text-xs text-ink-500 flex-1 min-w-60">Al crearla, el torneo pasa a <strong>En curso</strong> y la llave se publica en la página de la liga. Los cruces que no se hayan jugado se pueden seguir cambiando.</p>
        <SubmitButton pendingLabel="Creando…">Crear llave</SubmitButton>
      </div>
    </form>
  );
}

const TEXTO_CAMBIO = "Elige en cada lugar quién juega ahí, en la ronda que quieras: el que estaba se va al lugar del otro.";

/** Elegir clasificados, revisar los cruces y crear la eliminatoria. */
function PorArmar({ torneoId, enCurso, tabla, pendientes, jugados, fechaSugerida }: Props) {
  const grupos = [...new Set(tabla.map((r) => r.grupo!))].sort();
  const menor = Math.min(...grupos.map((g) => tabla.filter((r) => r.grupo === g && !r.retirado).length));
  const opciones = Array.from({ length: Math.min(8, menor) }, (_, i) => i + 1).filter((k) => grupos.length * k <= 16);
  const [porGrupo, setPorGrupo] = useState(opciones.includes(2) ? 2 : 1);
  const [cambios, setCambios] = useState<(string | null)[] | null>(null);
  const [tercer, setTercer] = useState(true);
  const [fecha, setFecha] = useState(fechaSugerida);
  const [state, formAction] = useActionState<ActionState, FormData>(armarEliminatoria, {});

  const base = useMemo(() => armarCruces(clasificados(tabla, porGrupo)), [tabla, porGrupo]);
  const cruces = cambios ?? base;
  const rondas = rondasDe(grupos.length * porGrupo)!;
  const directos = cruces.filter((x) => x == null).length;
  const fila = new Map(tabla.map((r) => [r.equipoId, r]));
  const dentro = new Set(cruces);
  const vigentes = tabla.filter((r) => !r.retirado);
  const elegir = (i: number, id: string) => {
    const nuevo = [...cruces];
    const otro = nuevo.indexOf(id);
    if (otro !== -1) nuevo[otro] = nuevo[i]; // ya estaba en el cuadro: se intercambian
    nuevo[i] = id;
    setCambios(nuevo);
  };
  const selector = (i: number) => {
    const id = cruces[i];
    if (id == null) return <p className="px-3 py-2.5 text-sm font-semibold text-lima-800 bg-lima-500/10 rounded-xl">Pasa directo</p>;
    const etiqueta = (r: (typeof tabla)[number]) => `${r.posicion}${r.grupo} · ${r.nombre}`;
    return (
      <select value={id} onChange={(e) => elegir(i, e.target.value)} aria-label={`Equipo de la llave ${Math.floor(i / 2) + 1}`} className={inputCls}>
        <optgroup label="Clasificados">{vigentes.filter((r) => dentro.has(r.equipoId)).map((r) => <option key={r.equipoId} value={r.equipoId}>{etiqueta(r)}</option>)}</optgroup>
        <optgroup label="No clasificados (mismo grupo)">{vigentes.filter((r) => !dentro.has(r.equipoId) && r.grupo === fila.get(id)?.grupo).map((r) => <option key={r.equipoId} value={r.equipoId}>{etiqueta(r)}</option>)}</optgroup>
      </select>
    );
  };
  const listo = enCurso && pendientes === 0 && jugados > 0;

  return (
    <>
      {!listo && (
        <p className={`${aviso} bg-amber-50 border-amber-200 text-amber-800`}>
          <Icono nombre="alerta" className="mr-1.5" />
          {!enCurso ? "El torneo no está en curso."
            : jugados === 0 ? "La fase de grupos aún no empieza. Cuando termine, aquí se arma la eliminatoria."
            : <>{plural(pendientes, "partido")} de la fase de grupos por capturar. Así quedarían los cruces <strong>con la tabla de hoy</strong>.</>}
        </p>
      )}
      <form action={formAction} onReset={sinReinicio} className="space-y-5">
        <input type="hidden" name="torneoId" value={torneoId} />
        <input type="hidden" name="cruces" value={JSON.stringify(cruces)} />
        <section className="bg-white rounded-2xl border border-ink-200 shadow-sm p-5 md:p-6">
          <h3 className="brand-title text-lg text-ink-900 mb-4">Clasificados</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
            <Field label="Pasan de cada grupo" htmlFor="el-pg">
              <select id="el-pg" name="porGrupo" value={porGrupo} onChange={(e) => { setPorGrupo(Number(e.target.value)); setCambios(null); }} className={inputCls}>
                {opciones.map((k) => <option key={k} value={k}>{k} · {grupos.length * k} equipos, desde {nombreRonda(rondasDe(grupos.length * k)![0].ronda).toLowerCase()}</option>)}
              </select>
            </Field>
            <Field label="Empieza a partir del" htmlFor="el-fecha">
              <input id="el-fecha" name="fechaInicio" type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} className={inputCls} />
            </Field>
            {rondas.length >= 2 && grupos.length * porGrupo >= 4 && (
              <label className="flex items-center gap-2 h-11 text-sm font-semibold text-ink-800">
                <input role="switch" type="checkbox" name="tercerLugar" checked={tercer} onChange={(e) => setTercer(e.target.checked)} className={toggleCls} />
                Partido por el tercer lugar
              </label>
            )}
          </div>
          <p className="text-xs text-ink-500 mt-3">
            Una ronda por semana, con los días, horarios, canchas y árbitros del torneo. Después puedes mover cada partido.
            {directos > 0 && ` Con ${grupos.length * porGrupo} equipos, ${directos === 1 ? "el mejor pasa directo" : `los ${directos} mejores pasan directo`} a ${nombreRonda(rondas[1].ronda).toLowerCase()}.`}
          </p>
        </section>

        <section className="bg-white rounded-2xl border border-ink-200 shadow-sm p-5 md:p-6">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div>
              <h3 className="brand-title text-lg text-ink-900">Cruces de {nombreRonda(rondas[0].ronda).toLowerCase()}</h3>
              <p className="text-xs text-ink-500 mt-0.5">Salen de la tabla de cada grupo. Si tu reglamento pide otros, cámbialos: los equipos se intercambian.</p>
            </div>
            {cambios && <button type="button" onClick={() => setCambios(null)} className="text-sm font-semibold text-azul-600 hover:text-azul-800"><Icono nombre="recargar" /> Cruces automáticos</button>}
          </div>
          <div className="grid md:grid-cols-2 gap-3">
            {Array.from({ length: cruces.length / 2 }, (_, k) => (
              <div key={k} className="rounded-xl border border-ink-200 p-3 space-y-2">
                <p className="text-xs font-bold text-ink-500">{rondas[0].corto}{rondas[0].llaves > 1 ? ` ${k + 1}` : ""}</p>
                {selector(k * 2)}
                {selector(k * 2 + 1)}
              </div>
            ))}
          </div>
        </section>
        <FormError error={state.error} />
        <div className="flex justify-end items-center gap-3">
          {listo ? <SubmitButton pendingLabel="Creando…">Crear eliminatoria</SubmitButton>
            : <span className="text-sm text-ink-500">Se podrá crear al terminar la fase de grupos</span>}
        </div>
      </form>
    </>
  );
}

/** Cuadro en juego: avance, horarios y campeón. */
function Armada({ torneoId, enCurso, llaves, desfasada, canchas, arbitros, directa }: Props) {
  const [cambiando, setCambiando] = useState(false);
  const [editar, setEditar] = useState<Llave | null>(null);
  const [deshacer, setDeshacer] = useState(false);
  const { campeon, subcampeon, tercero } = podio(llaves);
  const jugados = llaves.some((l) => l.estado === "finalizado" || l.estado === "en_curso");
  const sePuedeCambiar = enCurso && llaves.some((l) => opcionesCruce(llaves, l.ronda).length > 0);
  if (cambiando && sePuedeCambiar) return <CambiarCruces torneoId={torneoId} llaves={llaves} onClose={() => setCambiando(false)} />;
  return (
    <>
      {campeon && (
        <div className={`${aviso} bg-lima-500/10 border-lima-500/40 flex items-center gap-3 text-ink-800`}>
          <Icono nombre="trofeo" className="text-3xl text-amber-500 shrink-0" />
          <span>
            <strong className="block text-base text-ink-900">Campeón: {campeon.nombre}</strong>
            {subcampeon && `Subcampeón: ${subcampeon.nombre}`}{tercero && ` · Tercer lugar: ${tercero.nombre}`}
          </span>
        </div>
      )}
      {desfasada && (
        <p className={`${aviso} bg-amber-50 border-amber-200 text-amber-800`}>
          <Icono nombre="alerta" className="mr-1.5" />
          Los equipos del cuadro no coinciden con la tabla de grupos: se corrigió una ficha de grupos o se cambiaron los cruces a mano.
          {enCurso && !jugados && " Si la tabla cambió, deshaz la eliminatoria y vuelve a armarla."}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <p className="text-sm text-ink-500 flex-1 min-w-60">
          Captura cada resultado en <Link href="/admin/ficha" className="font-semibold text-azul-600 hover:underline">Ficha Arbitral</Link>: el ganador avanza solo.
        </p>
        {sePuedeCambiar && (
          <button onClick={() => setCambiando(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-azul-600 px-3 py-2 text-sm font-bold text-white hover:bg-azul-800">
            <Icono nombre="mover" /> Cambiar cruces
          </button>
        )}
        {enCurso && !jugados && (
          <button onClick={() => setDeshacer(true)} className="rounded-lg bg-red-50 px-3 py-2 text-sm font-bold text-red-600 hover:bg-red-100">Deshacer {directa ? "llave" : "eliminatoria"}</button>
        )}
      </div>
      <CuadroEliminatoria llaves={llaves} onProgramar={enCurso ? setEditar : undefined} />
      {editar && <HorarioModal torneoId={torneoId} l={editar} canchas={canchas} arbitros={arbitros} onClose={() => setEditar(null)} />}
      {deshacer && <DeshacerModal torneoId={torneoId} directa={directa != null} onClose={() => setDeshacer(false)} />}
    </>
  );
}

/** Llave editable: los cambios se ven al momento y se guardan juntos. */
function CambiarCruces({ torneoId, llaves, onClose }: { torneoId: string; llaves: Llave[]; onClose: () => void }) {
  // La llave como estaba al empezar: el servidor rechaza el cambio si ya es otra
  const [base] = useState(llaves);
  const [orden, setOrden] = useState(() => ordenActual(llaves));
  const [state, formAction] = useActionState<ActionState, FormData>(cambiarCruces, {});
  useEffect(() => { if (state.ok) onClose(); }, [state, onClose]);
  const vista = useMemo(() => { const v = reacomodar(base, orden); return typeof v === "string" ? base : v; }, [base, orden]);
  const cambio = firmaLlaves(vista) !== firmaLlaves(base);
  const intercambiar = (a: string, b: string) => {
    const paso = intercambio(vista, lugarDe(a), lugarDe(b));
    const nuevo = paso.map((i) => orden[i]);
    if (typeof reacomodar(base, nuevo) !== "string") setOrden(nuevo);
  };
  return (
    <form action={formAction} onReset={sinReinicio} className="space-y-5">
      <input type="hidden" name="torneoId" value={torneoId} />
      <input type="hidden" name="orden" value={JSON.stringify(orden)} />
      <input type="hidden" name="firma" value={firmaLlaves(base)} />
      <p className={`${aviso} bg-azul-600/5 border-azul-600/20 text-ink-700`}>
        <strong className="text-ink-900">Cambiar cruces.</strong> {TEXTO_CAMBIO} Los partidos ya jugados no cambian.
      </p>
      <CuadroEliminatoria llaves={vista} onIntercambiar={intercambiar} />
      <FormError error={state.error} />
      <div className="sticky bottom-0 z-20 -mx-4 md:-mx-6 flex flex-wrap justify-end gap-2 border-t border-ink-200 bg-white/95 backdrop-blur px-4 md:px-6 py-3">
        <button type="button" onClick={onClose} className={btnCancelar}>Cancelar</button>
        {cambio ? <SubmitButton>Guardar cruces</SubmitButton>
          : <button type="button" disabled className="rounded-xl bg-ink-200 px-4 py-2.5 text-sm font-bold text-ink-500">Sin cambios</button>}
      </div>
    </form>
  );
}

const btnCancelar = "rounded-xl border border-ink-200 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50";

function HorarioModal({ torneoId, l, canchas, arbitros, onClose }: { torneoId: string; l: Llave; canchas: Opcion[]; arbitros: Opcion[]; onClose: () => void }) {
  const [v, setV] = useState({ fecha: l.fecha ?? "", hora: l.hora ?? "", canchaId: l.canchaId ?? "", arbitroId: l.arbitroId ?? "" });
  const [state, formAction] = useActionState<ActionState, FormData>(programarLlave, {});
  useEffect(() => { if (state.ok) onClose(); }, [state, onClose]);
  const campo = (k: keyof typeof v) => ({ id: `ho-${k}`, name: k, value: v[k], className: inputCls, onChange: (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value })) });
  return (
    <Modal open onClose={onClose} title={`Horario · ${nombreRonda(l.ronda)}`}>
      <form action={formAction} onReset={sinReinicio} className="space-y-4">
        <input type="hidden" name="torneoId" value={torneoId} />
        <input type="hidden" name="llaveId" value={l.id} />
        <div className="grid grid-cols-2 gap-4">
          <Field label="Fecha" htmlFor="ho-fecha"><input type="date" required {...campo("fecha")} /></Field>
          <Field label="Hora" htmlFor="ho-hora"><input type="time" required {...campo("hora")} /></Field>
          <Field label="Cancha" htmlFor="ho-canchaId" className="col-span-2 sm:col-span-1">
            <select {...campo("canchaId")}><option value="">Por definir</option>{canchas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
          </Field>
          <Field label="Árbitro" htmlFor="ho-arbitroId" className="col-span-2 sm:col-span-1">
            <select {...campo("arbitroId")}><option value="">Por asignar</option>{arbitros.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}</select>
          </Field>
        </div>
        <FormError error={state.error} />
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={btnCancelar}>Cancelar</button><SubmitButton>Guardar horario</SubmitButton></div>
      </form>
    </Modal>
  );
}

function DeshacerModal({ torneoId, directa, onClose }: { torneoId: string; directa: boolean; onClose: () => void }) {
  const [state, formAction] = useActionState<ActionState, FormData>(deshacerEliminatoria, {});
  useEffect(() => { if (state.ok) onClose(); }, [state, onClose]);
  return (
    <Modal open onClose={onClose} title={directa ? "Deshacer llave" : "Deshacer eliminatoria"}>
      <form action={formAction} onReset={sinReinicio} className="space-y-4">
        <input type="hidden" name="torneoId" value={torneoId} />
        <p className="text-sm text-ink-700">{directa
          ? "Se borran la llave y sus partidos programados. Después puedes cambiar los equipos del torneo y volver a sortear."
          : "Se borran el cuadro y sus partidos programados. La fase de grupos no cambia y puedes volver a armar la eliminatoria."}</p>
        <FormError error={state.error} />
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={btnCancelar}>Cancelar</button><SubmitButton pendingLabel="Borrando…">Deshacer</SubmitButton></div>
      </form>
    </Modal>
  );
}
