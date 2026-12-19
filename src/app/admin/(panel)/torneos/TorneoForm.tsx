"use client";
import { useState, useActionState, useEffect, useMemo, useRef, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Field, inputCls, FormError, SubmitButton, useFormDraft, toggleCls } from "@/components/admin/ui";
import { Icono } from "@/components/Icono";
import { plural } from "@/lib/format";
import { ESTADO_TORNEO, RAMA, TIPO_FUTBOL } from "@/lib/labels";
import { EquipoFormModal } from "../equipos/EquiposClient";
import { ArbitroFormModal } from "../arbitros/ArbitrosClient";
import { CanchaFormModal } from "../canchas/CanchasClient";
import PanelesSeleccion from "./PanelesSeleccion";
import { LETRAS_GRUPO, MIN_POR_GRUPO, asignacionEfectiva } from "./GruposTorneo";
import { FORMATO_DIRECTA, MAX_DIRECTA, partidosPorRonda } from "@/lib/eliminatoria";
import FormatoTorneo from "./FormatoTorneo";
import EquiposTorneo from "./EquiposTorneo";
import type { TorneoRow, Opcion } from "./TorneosClient";
import { createTorneo, updateTorneo, type ActionState } from "./actions";

export interface SlotOcupado {
  torneoId: string; torneoNombre: string; dia: string; canchaId: string; hora: string;
}

const DIAS: { value: string; label: string }[] = [
  { value: "lunes", label: "Lun" }, { value: "martes", label: "Mar" },
  { value: "miercoles", label: "Mié" }, { value: "jueves", label: "Jue" },
  { value: "viernes", label: "Vie" }, { value: "sabado", label: "Sáb" },
  { value: "domingo", label: "Dom" },
];

export interface DesportsInfo {
  dias: { dia: string; horarios: string[] }[];
}



/** Tarjeta de una sección del formulario. */
function Seccion({ titulo, descripcion, children, accion }: {
  titulo: string; descripcion?: string; children: ReactNode; accion?: ReactNode;
}) {
  return (
    <section className="bg-white rounded-2xl border border-ink-200 shadow-sm p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
        <div>
          <h2 className="brand-title text-lg text-ink-900">{titulo}</h2>
          {descripcion && <p className="text-xs text-ink-500 mt-0.5">{descripcion}</p>}
        </div>
        {accion}
      </div>
      {children}
    </section>
  );
}

/**
 * Formulario de torneo en página propia (nuevo y editar). Desde aquí se
 * pueden crear equipos, árbitros y canchas sin salir (popup), y se arman los equipos
 * del torneo y sus grupos arrastrando.
 */
export default function TorneoForm({ torneo, equipos: equiposBase, canchas: canchasBase, arbitros: arbitrosBase, desports, ocupados }: {
  torneo: TorneoRow | null; equipos: Opcion[]; canchas: Opcion[]; arbitros: Opcion[];
  desports: DesportsInfo | null; ocupados: SlotOcupado[];
}) {
  const action = torneo ? updateTorneo : createTorneo;
  const [state, formAction] = useActionState<ActionState, FormData>(action, {});
  const { enviar, formKey, valor, valores } = useFormDraft(formAction, state.error);
  const [libre, setLibre] = useState(torneo?.categoriaLibre ?? true);
  const [ocultarFuturas, setOcultarFuturas] = useState(torneo?.ocultarJornadasFuturas ?? false);
  // Fechas garantizadas: se autollenan con el natural (equipos − 1) según los
  // equipos marcados; si el admin escribe un valor, ese manda
  const [selEquipos, setSelEquipos] = useState<string[]>(() => valores("equipos", torneo?.equipoIds ?? []));
  const numEquipos = selEquipos.length;
  // Fase de grupos (restaurada del borrador si el guardado falló)
  const [grupos, setGrupos] = useState(() => {
    const num = Number(valor("numGrupos", new Set(Object.values(torneo?.grupos ?? {})).size)) || 0;
    const asig: Record<string, string> = {};
    for (const id of valores("equipos", torneo?.equipoIds ?? [])) {
      const g = valor(`grupo__${id}`, torneo?.grupos[id] ?? "");
      if (g) asig[id] = g;
    }
    return { num: num >= 2 ? num : 0, asig };
  });
  // Eliminación directa: sin tabla ni fechas garantizadas; la llave se arma después
  const [directa, setDirecta] = useState(() => valor("formato", torneo?.formato ?? "ida") === FORMATO_DIRECTA);
  const llaveArmada = directa && (torneo?.conEliminatoria ?? false);
  // Equipos y árbitros creados desde esta pantalla (aún no llegan en props)
  const [equiposNuevos, setEquiposNuevos] = useState<Opcion[]>([]);
  const [arbitrosNuevos, setArbitrosNuevos] = useState<Opcion[]>([]);
  const equipos = useMemo(() => {
    const ids = new Set(equiposBase.map((e) => e.id));
    return [...equiposBase, ...equiposNuevos.filter((e) => !ids.has(e.id))].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }, [equiposBase, equiposNuevos]);
  const arbitros = useMemo(() => {
    const ids = new Set(arbitrosBase.map((e) => e.id));
    return [...arbitrosBase, ...arbitrosNuevos.filter((e) => !ids.has(e.id))].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }, [arbitrosBase, arbitrosNuevos]);
  const [canchasNuevas, setCanchasNuevas] = useState<Opcion[]>([]);
  const canchas = useMemo(() => {
    const ids = new Set(canchasBase.map((e) => e.id));
    return [...canchasBase, ...canchasNuevas.filter((e) => !ids.has(e.id))].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }, [canchasBase, canchasNuevas]);
  const [arbSel, setArbSel] = useState<string[]>(() => valores("arbitros", torneo?.arbitroIds ?? []));
  const [popup, setPopup] = useState<"equipo" | "arbitro" | "cancha" | null>(null);
  const asigGrupos = asignacionEfectiva(equipos, selEquipos, grupos.num, grupos.asig);
  const tamGrupos = grupos.num >= 2
    ? LETRAS_GRUPO.slice(0, grupos.num).map((l) => Object.values(asigGrupos).filter((x) => x === l).length)
    : null;
  // Canchas primero: los horarios se eligen por (día, cancha)
  const [canchasSel, setCanchasSel] = useState<string[]>(
    valores("canchas", torneo?.canchaIds ?? [])
  );
  // Slots reservados por OTROS torneos: `${dia}|${canchaId}` → (hora → torneo)
  const ocupadasDe = useMemo(() => {
    const m = new Map<string, Map<string, string>>();
    for (const o of ocupados) {
      if (torneo && o.torneoId === torneo.id) continue;
      const k = `${o.dia}|${o.canchaId}`;
      if (!m.has(k)) m.set(k, new Map());
      m.get(k)!.set(o.hora, o.torneoNombre);
    }
    return m;
  }, [ocupados, torneo]);
  const VACIO = useMemo(() => new Map<string, string>(), []);
  const [fechasManual, setFechasManual] = useState<string | null>(() => {
    const v = valor("partidosPorEquipo", torneo?.partidosPorEquipo ?? null);
    return v === "" ? null : v;
  });
  // Con grupos: el todos contra todos del grupo más grande; el campo es
  // opcional (vacío = cada grupo juega solo su todos contra todos)
  const natural = tamGrupos
    ? Math.max(...tamGrupos) >= 2 ? Math.max(...tamGrupos) - 1 : null
    : numEquipos >= 2 ? numEquipos - 1 : null;
  const gruposDesiguales = tamGrupos != null && new Set(tamGrupos).size > 1;
  const fechas = fechasManual ?? (natural != null && !gruposDesiguales ? String(natural) : "");
  const fechasNum = Number(fechas) || 0;
  // Con DE-SPORTS conectado, los horarios disponibles dependen de los días marcados
  const diasDisponibles = desports?.dias.map((d) => d.dia) ?? null;
  const [diasSel, setDiasSel] = useState<string[]>(() => {
    const base = valores("diasJuego", torneo?.diasJuego ?? ["sabado", "domingo"]);
    return diasDisponibles ? base.filter((d) => diasDisponibles.includes(d)) : base;
  });
  const router = useRouter();
  useEffect(() => {
    // Eliminación directa recién creada: sigue con su llave
    if (state.ok) router.push(state.llaveDe ? `/admin/torneos/${state.llaveDe}/eliminatoria` : "/admin/torneos");
  }, [state, router]);
  // Lugares por semana (día × cancha × hora marcados) contra los partidos de
  // una jornada: si no alcanzan, el calendario no se podrá generar
  const formRef = useRef<HTMLFormElement>(null);
  const [lugares, setLugares] = useState(0);
  const contarLugares = () => requestAnimationFrame(() => {
    const f = formRef.current;
    if (!f) return;
    const vistos = new Set<string>();
    f.querySelectorAll<HTMLInputElement>('input[name^="horarios__"]').forEach((i) => {
      if (i.disabled || !i.value || (i.type === "checkbox" && !i.checked)) return;
      vistos.add(`${i.name}|${i.value}`);
    });
    setLugares(vistos.size);
  });
  useEffect(() => { contarLugares(); }, [diasSel, canchasSel, formKey]);
  const porJornada = directa ? partidosPorRonda(numEquipos) : tamGrupos
    ? tamGrupos.reduce((a, t) => a + Math.floor(t / 2), 0)
    : Math.floor(numEquipos / 2);

  return (
    <>
      <form key={formKey} ref={formRef} action={enviar} onChange={contarLugares} onClick={contarLugares} className="space-y-5 pb-24">
        {torneo && <input type="hidden" name="id" value={torneo.id} />}

        <Seccion titulo="Datos generales">
          <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Nombre" htmlFor="to-nombre" className="sm:col-span-2">
            <input id="to-nombre" name="nombre" required defaultValue={valor("nombre", torneo?.nombre)} className={inputCls} />
          </Field>
          <Field label="Rama" htmlFor="to-rama">
            <select id="to-rama" name="rama" defaultValue={valor("rama", torneo?.rama ?? "varonil")} className={inputCls}>
              {Object.entries(RAMA).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label="Tipo de fútbol" htmlFor="to-tipo">
            <select id="to-tipo" name="tipoFutbol" defaultValue={valor("tipoFutbol", torneo?.tipoFutbol ?? "futbol_11")} className={inputCls}>
              {Object.entries(TIPO_FUTBOL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <input type="hidden" name="formato" value={directa ? FORMATO_DIRECTA : torneo && torneo.formato !== FORMATO_DIRECTA ? torneo.formato : "ida"} />
          <Field label="Fecha de inicio" htmlFor="to-inicio">
            <input id="to-inicio" name="fechaInicio" type="date" required defaultValue={valor("fechaInicio", torneo?.fechaInicio)} className={inputCls} />
          </Field>
          <Field label="Categoría" htmlFor="to-libre">
            <label className="flex items-center gap-2 h-11 text-sm text-ink-700">
              <input role="switch" id="to-libre" type="checkbox" name="categoriaLibre" checked={libre} onChange={(e) => setLibre(e.target.checked)} className={toggleCls} />
              Libre (sin límite de edad)
            </label>
          </Field>
          {!libre ? (
            <div className="grid grid-cols-2 gap-4">
              <Field label="Año nac. mín." htmlFor="to-anioMin">
                <input id="to-anioMin" name="categoriaAnioMin" type="number" min={1900} max={2100} defaultValue={valor("categoriaAnioMin", torneo?.categoriaAnioMin ?? "")} className={inputCls} />
              </Field>
              <Field label="Año nac. máx." htmlFor="to-anioMax">
                <input id="to-anioMax" name="categoriaAnioMax" type="number" min={1900} max={2100} defaultValue={valor("categoriaAnioMax", torneo?.categoriaAnioMax ?? "")} className={inputCls} />
              </Field>
            </div>
          ) : <div className="hidden sm:block" />}
          {torneo && (
            <Field label="Estado" htmlFor="to-estado" className="sm:col-span-2">
              <select id="to-estado" name="estado" defaultValue={valor("estado", torneo.estado)} className={inputCls}>
                {Object.entries(ESTADO_TORNEO)
                  // "Inscripciones" no tiene efecto en el sistema: solo se
                  // conserva como opción si el torneo ya la tiene
                  .filter(([value]) => value !== "inscripciones" || torneo.estado === "inscripciones")
                  .map(([value, info]) => <option key={value} value={value}>{info.label}</option>)}
              </select>
              <p className="text-xs text-ink-400 mt-1">
                &ldquo;En curso&rdquo; y &ldquo;Finalizado&rdquo; son visibles en el sitio público. Al {directa ? "crear la llave" : "generar el calendario"} pasa a &ldquo;En curso&rdquo; automáticamente.
              </p>
              <p className="text-xs text-amber-700 mt-1">
                Ojo: al guardar como Finalizado o Cancelado, el torneo pasa al historial y queda
                en solo lectura; para modificarlo después hay que reabrirlo.
              </p>
            </Field>
          )}
          </div>
        </Seccion>

        <Seccion titulo="Formato" descripcion="Elige cómo se juega el torneo; después agregas los equipos.">
          <input type="hidden" name="numGrupos" value={grupos.num} />
          <FormatoTorneo
            tipo={directa ? "directa" : grupos.num >= 2 ? "grupos" : "liga"}
            num={grupos.num}
            bloqueo={llaveArmada ? "La llave ya está armada. Para cambiar el formato o los equipos, primero deshazla en “Ver llave”."
              : (torneo?.conResultados ?? 0) > 0 ? "Ya hay resultados: el formato y los grupos no se pueden cambiar." : null}
            sinDirecta={!directa && (torneo?.partidos ?? 0) > 0}
            onTipo={(tipo) => {
              setDirecta(tipo === "directa");
              setGrupos((g) => ({ ...g, num: tipo === "grupos" ? Math.max(2, g.num) : 0 }));
            }}
            onNum={(num) => setGrupos((g) => ({ ...g, num }))} />
        </Seccion>

        <Seccion
          titulo={`Equipos${numEquipos ? ` (${numEquipos})` : ""}`}
          descripcion={llaveArmada ? "La llave ya está armada con estos equipos: para cambiarlos, primero deshazla en “Ver llave”."
            : directa ? `Agrega de 2 a ${MAX_DIRECTA} equipos. Con 4, 8, 16 o 32 la llave queda completa; con otro número, algunos pasan directo a la segunda ronda.`
            : grupos.num >= 2
            ? `Agrega los equipos: al menos ${MIN_POR_GRUPO} por grupo (${grupos.num * MIN_POR_GRUPO} en total).`
            : "Agrega los equipos que participan en el torneo."}
        >
          <EquiposTorneo
            equipos={equipos}
            seleccion={selEquipos}
            num={grupos.num}
            elegidos={grupos.asig}
            bloqueado={(torneo?.conResultados ?? 0) > 0}
            onSeleccion={(ids, asig) => {
              setSelEquipos(ids);
              if (asig) setGrupos((g) => ({ ...g, asig }));
            }}
            onGrupos={(asig) => setGrupos((g) => ({ ...g, asig }))}
            onNuevoEquipo={() => setPopup("equipo")}
            complemento={!directa && natural != null && (
            <Field label="Partidos por equipo (fechas garantizadas)" htmlFor="to-fechas" >
              <input
                id="to-fechas"
                name="partidosPorEquipo"
                type="number"
                required={!tamGrupos}
                placeholder={tamGrupos ? "Todos contra todos en su grupo" : undefined}
                min={natural}
                max={200}
                value={fechas}
                onChange={(e) => setFechasManual(e.target.value === "" ? null : e.target.value)}
                className={`${inputCls} bg-white`}
              />
              <p className="text-xs text-ink-400 mt-1.5">
                {tamGrupos && !fechas
                  ? `Vacío: cada grupo juega su todos contra todos${gruposDesiguales ? " (los grupos más chicos juegan menos partidos)" : ""}. ` +
                    `Escribe un número (mínimo ${natural}) para que todos los equipos jueguen lo mismo.`
                  : fechasNum > natural
                  ? `Excede el todos-contra-todos (${natural}): habrá cruces repetidos, balanceados ` +
                    `automáticamente — ningún par se enfrentará más de ${Math.ceil(fechasNum / natural)} veces.`
                  : `Mínimo ${natural} con ${tamGrupos ? `grupos de ${natural + 1}` : numEquipos} equipos (todos contra todos); puedes aumentarlo para garantizar más fechas.`}
              </p>
            </Field>
          )}
          />
        </Seccion>

        <Seccion
          titulo="Canchas, días y horarios"
          descripcion="Dónde y cuándo se juega. El calendario solo programa partidos en estos horarios."
          accion={
            <button type="button" onClick={() => setPopup("cancha")}
              className="inline-flex items-center gap-1 text-sm font-bold text-azul-600 hover:text-azul-800">
              <Icono nombre="mas" /> Nueva cancha
            </button>
          }
        >
          <div className="grid sm:grid-cols-2 gap-4">
          <Field label={`Canchas a jugar (${canchas.length} disponibles)`} htmlFor="to-canchas" className="sm:col-span-2">
            <CheckGrid
              name="canchas"
              options={canchas}
              defaults={valores("canchas", torneo?.canchaIds ?? [])}
              seleccion={canchasSel}
              onSelectionChange={setCanchasSel}
            />
            <p className="text-xs text-ink-400 mt-1.5">
              Marca primero las canchas: los horarios se eligen por cancha y por día.
            </p>
          </Field>
          <Field label="Días de juego" htmlFor="to-dias" className="sm:col-span-2">
            <div className="flex flex-wrap gap-3 rounded-xl border border-ink-200 bg-ink-50 p-3">
              {(desports ? DIAS.filter((d) => diasDisponibles!.includes(d.value)) : DIAS).map((d) => (
                <label key={d.value} className="flex items-center gap-1.5 text-sm text-ink-700">
                  <input role="switch"
                    type="checkbox"
                    name="diasJuego"
                    value={d.value}
                    checked={diasSel.includes(d.value)}
                    onChange={(e) =>
                      setDiasSel((prev) => e.target.checked ? [...prev, d.value] : prev.filter((x) => x !== d.value))
                    }
                    className={toggleCls}
                  />
                  {d.label}
                </label>
              ))}
            </div>
            {desports && (
              <p className="text-xs text-ink-400 mt-1.5">Días con cámara en la plataforma DE-SPORTS.</p>
            )}
          </Field>
          <Field label="Horarios por cancha y día" htmlFor="to-horarios" className="sm:col-span-2">
            {canchasSel.length === 0 ? (
              <p className="text-sm text-ink-400 rounded-xl border border-ink-200 bg-ink-50 p-3">
                Marca primero las canchas a jugar.
              </p>
            ) : diasSel.length === 0 ? (
              <p className="text-sm text-ink-400 rounded-xl border border-ink-200 bg-ink-50 p-3">
                Marca los días de juego; después eliges los horarios de cada cancha en cada día.
              </p>
            ) : (
              <div className="space-y-3">
                {DIAS.filter((d) => diasSel.includes(d.value)).map((d) =>
                  canchas.filter((c) => canchasSel.includes(c.id)).map((c) => {
                    const name = `horarios__${d.value}__${c.id}`;
                    const defaults = valores(
                      name,
                      torneo?.horariosPorCancha?.[d.value]?.[c.id]
                        ?? (torneo && !torneo.horariosPorCancha ? torneo.horarios : [])
                    );
                    const ocupadas = ocupadasDe.get(`${d.value}|${c.id}`) ?? VACIO;
                    const etiqueta = `${d.label} · ${c.nombre}`;
                    return desports ? (
                      <HorariosSlotDesports
                        key={name}
                        name={name}
                        etiqueta={etiqueta}
                        franjas={desports.dias.find((x) => x.dia === d.value)?.horarios ?? []}
                        defaults={defaults}
                        ocupadas={ocupadas}
                      />
                    ) : (
                      <HorariosSlotInput key={name} name={name} etiqueta={etiqueta} defaults={defaults} ocupadas={ocupadas} />
                    );
                  })
                )}
              </div>
            )}
            {porJornada > 0 && canchasSel.length > 0 && diasSel.length > 0 && (
              lugares < porJornada ? (
                <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 mt-2">
                  <Icono nombre="alerta" className="mr-1" />
                  {directa ? "La ronda más cargada" : "Cada jornada"} tiene {plural(porJornada, "partido")} y llevas {plural(lugares, "horario")} por semana.
                  Marca al menos {porJornada} (sumando canchas y días) para poder {directa ? "armar la llave" : "generar el calendario"}.
                </p>
              ) : (
                <p className="text-xs text-ink-500 mt-2">
                  {plural(lugares, "horario")} por semana para {plural(porJornada, "partido")} {directa ? "en la ronda más cargada" : "por jornada"}.
                </p>
              )
            )}
            <p className="text-xs text-ink-400 mt-1.5">
              {desports
                ? "Cada bloque muestra las franjas de cámara de ese día; las tachadas ya están reservadas por otro torneo (el mismo horario en otra cancha sí se puede)."
                : "Los horarios reservados por otros torneos en la misma cancha y día no se pueden repetir. Conecta el ID de DE-SPORTS en Configuración para elegir franjas de cámara."}
            </p>
          </Field>
          </div>
        </Seccion>

        <Seccion
          titulo={`Árbitros${arbSel.length ? ` (${arbSel.length})` : ""}`}
          descripcion="Quiénes pueden pitar en este torneo; el calendario los reparte."
        >
          {arbSel.filter((id) => arbitros.some((x) => x.id === id)).map((id) => <input key={id} type="hidden" name="arbitros" value={id} />)}
          <PanelesSeleccion
            items={arbitros.map((x) => ({ id: x.id, nombre: x.nombre, color: "#334155" }))}
            seleccion={arbSel}
            zonas={[{
              id: "torneo", titulo: `En el torneo (${arbSel.length})`,
              ids: arbitros.filter((x) => arbSel.includes(x.id)).map((x) => x.id),
              vacio: "Agrega árbitros con ＋ o arrástralos aquí.",
            }]}
            tituloDisponibles="Árbitros disponibles"
            buscar="Buscar árbitro…"
            vacioTotal="Aún no hay árbitros: crea uno con “Nuevo árbitro”."
            nuevo={{ label: "Nuevo árbitro", onClick: () => setPopup("arbitro") }}
            onAgregar={(ids) => setArbSel((prev) => [...prev, ...ids.filter((id) => !prev.includes(id))])}
            onQuitar={(id) => setArbSel((prev) => prev.filter((x) => x !== id))}
            columnasZona={2}
          />
        </Seccion>

        <Seccion titulo="Partidos y costos">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Field label="Duración (min)" htmlFor="to-duracion">
            <input id="to-duracion" name="duracionPartido" type="number" min={20} max={150} defaultValue={valor("duracionPartido", torneo?.duracionPartido ?? 90)} className={inputCls} />
          </Field>
          <Field label="Descanso entre partidos (min)" htmlFor="to-descanso">
            <input id="to-descanso" name="descansoEntrePartidos" type="number" min={0} max={120} defaultValue={valor("descansoEntrePartidos", torneo?.descansoEntrePartidos ?? 30)} className={inputCls} />
          </Field>
          <Field label="Costo inscripción ($)" htmlFor="to-inscripcion">
            <input id="to-inscripcion" name="costoInscripcion" type="number" min={0} step="0.01" defaultValue={valor("costoInscripcion", torneo ? Number(torneo.costoInscripcion) : 0)} className={inputCls} />
          </Field>
          <Field label="Costo arbitraje por partido ($)" htmlFor="to-arbitraje">
            <input id="to-arbitraje" name="costoArbitraje" type="number" min={0} step="0.01" defaultValue={valor("costoArbitraje", torneo ? Number(torneo.costoArbitraje) : 0)} className={inputCls} />
          </Field>
          </div>
        </Seccion>

        {!directa && <Seccion titulo="Página pública" descripcion="Cómo se ve el rol de este torneo en el sitio de la liga">
          <label className="flex items-start gap-3 text-sm text-ink-700 cursor-pointer">
            <input role="switch" type="checkbox" name="ocultarJornadasFuturas" checked={ocultarFuturas}
              onChange={(e) => setOcultarFuturas(e.target.checked)} className={toggleCls} />
            <span>
              <span className="block font-semibold text-ink-900">Mostrar solo las jornadas terminadas y la actual</span>
              <span className="block text-xs text-ink-500 mt-0.5">
                Las siguientes jornadas se publican solas conforme avanza el torneo. En el panel, la liga,
                los capitanes y los árbitros siguen viendo el calendario completo.
              </span>
            </span>
          </label>
        </Seccion>}

        {/* Barra fija para guardar */}
        <div className="fixed bottom-0 inset-x-0 lg:left-64 z-30 border-t border-ink-200 bg-white/95 backdrop-blur px-4 md:px-6 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-0"><FormError error={state.error} /></div>
            <Link href="/admin/torneos" className="rounded-xl border border-ink-200 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50">
              Cancelar
            </Link>
            <SubmitButton>{torneo ? "Guardar cambios" : directa && numEquipos >= 2 ? "Crear y armar la llave" : "Crear torneo"}</SubmitButton>
          </div>
        </div>
      </form>

      {/* Popups fuera del form del torneo (un form no puede ir dentro de otro) */}
      {popup === "equipo" && (
        <EquipoFormModal
          equipo={null}
          onClose={() => setPopup(null)}
          onCreado={(e) => {
            setEquiposNuevos((prev) => [...prev, e]);
            setSelEquipos((prev) => [...prev, e.id]);
          }}
        />
      )}
      {popup === "cancha" && (
        <CanchaFormModal
          cancha={null}
          onClose={() => setPopup(null)}
          onCreado={(c) => {
            setCanchasNuevas((prev) => [...prev, c]);
            setCanchasSel((prev) => [...prev, c.id]);
          }}
        />
      )}
      {popup === "arbitro" && (
        <ArbitroFormModal
          arbitro={null}
          onClose={() => setPopup(null)}
          onCreado={(a) => {
            setArbitrosNuevos((prev) => [...prev, a]);
            setArbSel((prev) => [...prev, a.id]);
          }}
        />
      )}
    </>
  );
}

function CheckGrid({ name, options, defaults, onSelectionChange, filtrable = false, seleccion }: {
  name: string; options: Opcion[]; defaults: string[];
  onSelectionChange?: (ids: string[]) => void;
  filtrable?: boolean;
  /** Controlado desde fuera (p. ej. para marcar un registro recién creado) */
  seleccion?: string[];
}) {
  const [selInterno, setSel] = useState<string[]>(defaults.filter((d) => options.some((o) => o.id === d)));
  const sel = seleccion ?? selInterno;
  const [filtro, setFiltro] = useState("");
  const q = filtro.trim().toLowerCase();
  // Los que no coinciden se ocultan con CSS (no se desmontan): así los ya
  // palomeados siguen enviándose con el form aunque el filtro no los muestre
  const coincide = (o: Opcion) => !q || o.nombre.toLowerCase().includes(q);
  const visibles = options.filter(coincide);
  const toggle = (id: string, checked: boolean) => {
    const next = checked ? [...sel, id] : sel.filter((x) => x !== id);
    setSel(next);
    onSelectionChange?.(next);
  };
  // "Seleccionar todo" opera sobre lo visible: con filtro activo marca (o
  // desmarca) solo las coincidencias, sin tocar lo demás ya seleccionado
  const todasVisibles = visibles.length > 0 && visibles.every((o) => sel.includes(o.id));
  const toggleTodo = () => {
    const ids = visibles.map((o) => o.id);
    const next = todasVisibles
      ? sel.filter((x) => !ids.includes(x))
      : [...new Set([...sel, ...ids])];
    setSel(next);
    onSelectionChange?.(next);
  };
  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        {filtrable && options.length > 0 && (
          <input
            type="search"
            value={filtro}
            onChange={(e) => setFiltro(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
            placeholder="Filtrar por nombre…"
            aria-label="Filtrar la lista"
            className={`${inputCls} flex-1`}
          />
        )}
        {options.length > 0 && (
          <button
            type="button"
            onClick={toggleTodo}
            className="ml-auto shrink-0 text-xs font-semibold text-azul-600 hover:text-azul-800 whitespace-nowrap"
          >
            {todasVisibles ? "Quitar todo" : "Seleccionar todo"}
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 max-h-44 overflow-y-auto rounded-xl border border-ink-200 bg-ink-50 p-3">
        {options.map((o) => (
          <label key={o.id} className={`flex items-center gap-2 text-sm text-ink-700 ${coincide(o) ? "" : "hidden"}`}>
            <input role="switch"
              type="checkbox"
              name={name}
              value={o.id}
              checked={sel.includes(o.id)}
              onChange={(e) => toggle(o.id, e.target.checked)}
              className={toggleCls}
            />
            <span className="truncate">{o.nombre}</span>
          </label>
        ))}
        {options.length === 0 && <p className="text-xs text-ink-400 col-span-full">No hay registros activos</p>}
        {options.length > 0 && visibles.length === 0 && (
          <p className="text-xs text-ink-400 col-span-full">Nada coincide con “{filtro}”</p>
        )}
      </div>
      {filtrable && q && sel.length > 0 && (
        <p className="text-xs text-ink-400 mt-1.5">
          {plural(sel.length, "seleccionado")} en total (el filtro no des-selecciona).
        </p>
      )}
    </div>
  );
}

/**
 * Franjas de cámara de UN día (liga conectada a DE-SPORTS): cada día elige
 * entre sus propias franjas — el rol solo programa donde sí se graba ese día.
 */
/**
 * Franjas de cámara de UNA cancha en UN día (liga conectada a DE-SPORTS).
 * Las horas reservadas por otro torneo vigente salen deshabilitadas, con el
 * nombre del torneo que las ocupa; "Seleccionar todo" marca solo las libres.
 */
function HorariosSlotDesports({ name, etiqueta, franjas, defaults, ocupadas }: {
  name: string; etiqueta: string; franjas: string[]; defaults: string[];
  ocupadas: Map<string, string>; // hora → nombre del torneo que la reserva
}) {
  const libres = franjas.filter((h) => !ocupadas.has(h));
  const [sel, setSel] = useState<string[]>(defaults.filter((h) => libres.includes(h)));
  const todas = libres.length > 0 && sel.length === libres.length;
  return (
    <div className="rounded-xl border border-ink-200 bg-ink-50 p-3">
      <div className="flex items-center justify-between gap-3 mb-2">
        <p className="text-xs font-bold uppercase tracking-wider text-ink-500">
          {etiqueta}
          {libres.length > 0 && sel.length === 0 && (
            <span className="ml-2 normal-case tracking-normal font-normal text-ink-400">sin horarios: no se juega aquí</span>
          )}
        </p>
        {libres.length > 0 && (
          <button
            type="button"
            onClick={() => setSel(todas ? [] : [...libres])}
            className="text-xs font-semibold text-azul-600 hover:text-azul-800"
          >
            {todas ? "Quitar todo" : "Seleccionar todo"}
          </button>
        )}
      </div>
      {franjas.length === 0 ? (
        <p className="text-sm text-ink-400">Este día no tiene franjas de cámara.</p>
      ) : libres.length === 0 ? (
        <p className="text-sm text-ink-400">
          Todas las franjas de este día en esta cancha están reservadas por otros torneos.
        </p>
      ) : (
        <div className="flex flex-wrap gap-x-4 gap-y-2 max-h-32 overflow-y-auto">
          {franjas.map((h) => {
            const dueno = ocupadas.get(h);
            return (
              <label
                key={h}
                title={dueno ? `Reservado por “${dueno}”` : undefined}
                className={`flex items-center gap-1.5 text-sm ${dueno ? "text-ink-300 cursor-not-allowed" : "text-ink-700"}`}
              >
                <input role="switch"
                  type="checkbox"
                  name={name}
                  value={h}
                  disabled={!!dueno}
                  checked={!dueno && sel.includes(h)}
                  onChange={(e) =>
                    setSel((prev) => e.target.checked ? [...prev, h] : prev.filter((x) => x !== h))
                  }
                  className={toggleCls}
                />
                <span className={`font-mono ${dueno ? "line-through" : ""}`}>{h}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Editor libre de horarios de UNA cancha en UN día, con aviso de ocupados. */
function HorariosSlotInput({ name, etiqueta, defaults, ocupadas }: {
  name: string; etiqueta: string; defaults: string[];
  ocupadas: Map<string, string>; // hora → nombre del torneo que la reserva
}) {
  const [horas, setHoras] = useState<string[]>(defaults.length ? defaults : ["10:00"]);
  const conflicto = horas.find((h) => ocupadas.has(h));
  return (
    <div className="rounded-xl border border-ink-200 bg-ink-50 p-3">
      <p className="text-xs font-bold uppercase tracking-wider text-ink-500 mb-2">{etiqueta}</p>
      <div className="flex flex-wrap items-center gap-2">
        {horas.map((h, i) => (
          <span key={i} className="inline-flex items-center gap-1 rounded-xl border border-ink-200 bg-white pl-2.5 pr-1.5 py-1.5">
            <input
              type="time"
              name={name}
              required
              value={h}
              onChange={(e) => setHoras((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
              aria-label={`Horario ${i + 1} (${etiqueta})`}
              className="bg-transparent text-sm text-ink-900 outline-none"
            />
            {horas.length > 1 && (
              <button
                type="button"
                aria-label={`Quitar horario ${i + 1} (${etiqueta})`}
                onClick={() => setHoras((prev) => prev.filter((_, j) => j !== i))}
                className="w-6 h-6 rounded-lg text-ink-400 hover:text-red-600 hover:bg-red-50 text-sm leading-none flex items-center justify-center"
              >
                <Icono nombre="cerrar" />
              </button>
            )}
          </span>
        ))}
        <button
          type="button"
          onClick={() => setHoras((prev) => [...prev, ""])}
          className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-azul-400 px-3 py-2 text-sm font-semibold text-azul-600 hover:bg-azul-600/5"
        >
          <Icono nombre="mas" className="text-base" /> Agregar horario
        </button>
      </div>
      {conflicto && (
        <p className="mt-2 text-xs font-semibold text-red-600">
          Las {conflicto} ya están reservadas aquí por “{ocupadas.get(conflicto)}”; elige otra hora.
        </p>
      )}
    </div>
  );
}

