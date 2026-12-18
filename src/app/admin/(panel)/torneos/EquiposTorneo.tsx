"use client";
import { useMemo, type ReactNode } from "react";
import { Icono } from "@/components/Icono";
import { LETRAS_GRUPO, MIN_POR_GRUPO, asignacionEfectiva } from "./GruposTorneo";
import PanelesSeleccion from "./PanelesSeleccion";

export interface EquipoOpcion {
  id: string; nombre: string; colorLocal?: string;
  horarioFijo?: string | null;
}

/** Copia barajada (Fisher-Yates) para el sorteo de grupos. */
function barajar<T>(lista: T[]): T[] {
  const mezcla = [...lista];
  for (let i = mezcla.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [mezcla[i], mezcla[j]] = [mezcla[j], mezcla[i]];
  }
  return mezcla;
}

/**
 * Equipos del torneo y su reparto en grupos (el formato se elige antes, en
 * FormatoTorneo). Arriba: sorteo y, al lado, lo que mande el form (partidos por
 * equipo). Abajo: disponibles ↔ participantes (una columna, o una por grupo) con arrastrar y
 * soltar, selector de grupo por equipo y quitar.
 *
 * Envía en el form: equipos (uno por id) y grupo__<id>.
 */
export default function EquiposTorneo({
  equipos, seleccion, num, elegidos, bloqueado, onSeleccion, onGrupos, onNuevoEquipo, complemento,
}: {
  equipos: EquipoOpcion[];
  seleccion: string[];
  num: number;
  /** Grupo elegido por el admin para cada equipo (los demás se reparten solos) */
  elegidos: Record<string, string>;
  /** Hay resultados: los grupos ya no se pueden cambiar */
  bloqueado: boolean;
  onSeleccion: (ids: string[], grupos?: Record<string, string>) => void;
  onGrupos: (asignacion: Record<string, string>) => void;
  onNuevoEquipo: () => void;
  /** Se muestra junto al reparto (p. ej. partidos por equipo) */
  complemento?: ReactNode;
}) {
  const porId = useMemo(() => new Map(equipos.map((e) => [e.id, e])), [equipos]);
  const conGrupos = num >= 2;
  const letras = LETRAS_GRUPO.slice(0, num);
  const asignacion = useMemo(() => asignacionEfectiva(equipos, seleccion, num, elegidos), [equipos, seleccion, num, elegidos]);
  const elegidosOrdenados = [...seleccion].filter((id) => porId.has(id))
    .sort((a, b) => porId.get(a)!.nombre.localeCompare(porId.get(b)!.nombre, "es"));

  const agregar = (ids: string[], zona?: string) => {
    const nuevos = ids.filter((id) => !seleccion.includes(id));
    if (!nuevos.length) return;
    const destino = conGrupos && !bloqueado && zona && letras.includes(zona) ? zona : undefined;
    // Con grupo destino se fija; si no, van al grupo con menos equipos
    onSeleccion([...seleccion, ...nuevos], destino ? { ...asignacion, ...Object.fromEntries(nuevos.map((id) => [id, destino])) } : undefined);
  };
  const mover = (id: string, letra: string) => onGrupos({ ...asignacion, [id]: letra });

  const items = equipos.map((e) => ({
    id: e.id, nombre: e.nombre, color: e.colorLocal,
    etiqueta: e.horarioFijo ? (
      <span title="Horario fijo pagado" className="text-[10px] font-bold text-amber-700 bg-amber-50 rounded px-1.5 py-0.5 whitespace-nowrap">
        <Icono nombre="reloj" /> {e.horarioFijo}
      </span>
    ) : undefined,
  }));
  const zonas = conGrupos
    ? letras.map((l) => {
        const ids = elegidosOrdenados.filter((id) => asignacion[id] === l);
        return {
          id: l, ids, vacio: "Suelta equipos aquí",
          titulo: <>Grupo {l} <span className="font-normal normal-case tracking-normal text-ink-400">· {ids.length} equipos</span>
            {ids.length < MIN_POR_GRUPO && <span className="ml-1 normal-case tracking-normal text-amber-700">(mínimo {MIN_POR_GRUPO})</span>}</>,
        };
      })
    : [{ id: "torneo", ids: elegidosOrdenados, titulo: `En el torneo (${elegidosOrdenados.length})`, vacio: "Agrega equipos con ＋ o arrástralos aquí." }];

  // Equipos que faltan para completar el mínimo de cada grupo
  const faltan = conGrupos ? zonas.reduce((n, z) => n + Math.max(0, MIN_POR_GRUPO - z.ids.length), 0) : 0;

  return (
    <div className="space-y-4">
      {/* Lo que viaja en el form */}
      {elegidosOrdenados.map((id) => <input key={id} type="hidden" name="equipos" value={id} />)}
      {conGrupos && elegidosOrdenados.map((id) => <input key={`g${id}`} type="hidden" name={`grupo__${id}`} value={asignacion[id] ?? ""} />)}

      {(conGrupos || complemento) && (
        <div className="grid lg:grid-cols-2 gap-4 rounded-xl bg-ink-50 border border-ink-200 p-4">
          {conGrupos && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-ink-700">Reparto en {num} grupos</p>
                {!bloqueado && elegidosOrdenados.length > 1 && (
                  <button type="button" onClick={() => onGrupos(Object.fromEntries(barajar(elegidosOrdenados).map((id, i) => [id, letras[i % letras.length]])))}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-ink-200 bg-white px-3 py-2 text-xs font-semibold text-azul-600 hover:bg-azul-600/5">
                    <Icono nombre="recargar" /> Sortear grupos
                  </button>
                )}
              </div>
              {faltan > 0 && (
                <p className="mt-1.5 text-xs font-semibold text-amber-700">
                  <Icono nombre="alerta" className="mr-1" />
                  {elegidosOrdenados.length < num * MIN_POR_GRUPO
                    ? `${faltan === 1 ? "Falta 1 equipo" : `Faltan ${faltan} equipos`} para tener al menos ${MIN_POR_GRUPO} en cada grupo.`
                    : `Reparte los equipos: cada grupo necesita al menos ${MIN_POR_GRUPO}.`}
                </p>
              )}
              <p className="text-xs text-ink-500 mt-1.5">
                {bloqueado ? "Ya hay resultados: los grupos no se pueden cambiar."
                  : "Los equipos se reparten solos. Arrastra uno a otro grupo o usa su letra."}
              </p>
            </div>
          )}
          {complemento && <div>{complemento}</div>}
        </div>
      )}

      <PanelesSeleccion
        items={items}
        seleccion={seleccion}
        zonas={zonas}
        tituloDisponibles="Equipos disponibles"
        buscar="Buscar equipo…"
        vacioTotal="Aún no hay equipos: crea uno con “Nuevo equipo”."
        nuevo={{ label: "Nuevo equipo", onClick: onNuevoEquipo }}
        onAgregar={agregar}
        onQuitar={(id) => onSeleccion(seleccion.filter((x) => x !== id))}
        onMover={conGrupos && !bloqueado ? mover : undefined}
        acciones={conGrupos && !bloqueado ? (id, z) => (
          <select value={z} onChange={(e) => mover(id, e.target.value)}
            aria-label={`Grupo de ${porId.get(id)?.nombre}`}
            className="rounded-md border border-ink-200 bg-white px-1.5 py-0.5 text-xs font-semibold text-ink-700">
            {letras.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        ) : undefined}
        columnasZona={2}
      />
    </div>
  );
}
