"use client";
import type { ReactNode } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Icono } from "@/components/Icono";

/**
 * Filtros del panel: todas las pantallas los muestran igual.
 *
 * - Van en una barra propia debajo del título (las acciones como "Nuevo…" se
 *   quedan en el encabezado).
 * - Cada filtro lleva su etiqueta visible arriba (TORNEO, JORNADA, EQUIPO…).
 * - Un filtro aplicado se marca en azul y aparece "Limpiar filtros".
 * - Combos nativos: caben con muchas opciones y en celular abren el selector
 *   del sistema. Las vistas de 2–3 opciones (Pendientes / Completadas) son un
 *   control segmentado con la misma altura.
 */

const control =
  "h-11 w-full rounded-xl border bg-white text-sm text-ink-900 outline-none transition focus:border-azul-600 focus:ring-2 focus:ring-azul-600/25";
const normal = "border-ink-200 hover:border-ink-300";
const aplicado = "border-azul-500 ring-1 ring-azul-500/30 font-semibold text-azul-800";

function Etiqueta({ children }: { children: ReactNode }) {
  return <span className="block text-[11px] font-bold uppercase tracking-wider text-ink-500 mb-1">{children}</span>;
}

/** Contenedor de los filtros de una pantalla. */
export function BarraFiltros({ children, onLimpiar, resumen }: {
  children: ReactNode;
  /** Si hay filtros aplicados: muestra "Limpiar filtros" */
  onLimpiar?: (() => void) | null;
  /** Texto a la derecha, p. ej. "12 de 40 torneos" */
  resumen?: ReactNode;
}) {
  return (
    <div role="search" className="flex flex-wrap items-end gap-3 mb-5">
      {children}
      {(onLimpiar || resumen) && (
        <div className="flex items-center gap-3 h-11 ml-auto">
          {resumen && <span className="text-sm text-ink-500 whitespace-nowrap">{resumen}</span>}
          {onLimpiar && (
            <button type="button" onClick={onLimpiar}
              className="inline-flex items-center gap-1 text-sm font-semibold text-azul-600 hover:text-azul-800 whitespace-nowrap">
              <Icono nombre="cerrar" /> Limpiar filtros
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const anchos = { sm: "sm:w-44", md: "sm:w-52", lg: "sm:w-72" } as const;

/** Combo con etiqueta. `todos` agrega la opción vacía ("Todos los equipos"). */
export function FiltroSelect({ etiqueta, valor, onCambiar, todos, opciones, children, ancho = "md", activo }: {
  etiqueta: string;
  valor: string;
  onCambiar: (v: string) => void;
  todos?: string;
  opciones?: { value: string; label: string }[];
  /** En lugar de `opciones`: <option>/<optgroup> propios */
  children?: ReactNode;
  ancho?: keyof typeof anchos;
  /** Se marca como aplicado; por defecto, si el valor no está vacío y hay opción "todos" */
  activo?: boolean;
}) {
  const marcado = activo ?? (!!todos && valor !== "");
  return (
    <label className={`flex-1 min-w-[9.5rem] sm:flex-none ${anchos[ancho]}`}>
      <Etiqueta>{etiqueta}</Etiqueta>
      <select value={valor} onChange={(e) => onCambiar(e.target.value)} className={`${control} px-3 ${marcado ? aplicado : normal}`}>
        {todos && <option value="">{todos}</option>}
        {opciones?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        {children}
      </select>
    </label>
  );
}

/** Buscador de texto libre: el doble de ancho que un combo (26rem) y renglón completo en celular. */
export function FiltroBuscar({ etiqueta = "Buscar", valor, onCambiar, placeholder }: {
  etiqueta?: string; valor: string; onCambiar: (v: string) => void; placeholder: string;
}) {
  return (
    <label className="w-full sm:w-[26rem] sm:max-w-full">
      <Etiqueta>{etiqueta}</Etiqueta>
      <span className="relative block">
        <Icono nombre="buscar" className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400 pointer-events-none" />
        <input type="search" value={valor} onChange={(e) => onCambiar(e.target.value)} placeholder={placeholder}
          className={`${control} pl-9 pr-3 ${valor ? aplicado : normal}`} />
      </span>
    </label>
  );
}

/** Control segmentado para vistas de 2–3 opciones, con su conteo opcional. */
export function FiltroVista<T extends string | boolean>({ etiqueta = "Mostrar", valor, onCambiar, opciones }: {
  etiqueta?: string;
  valor: T;
  onCambiar: (v: T) => void;
  opciones: { value: T; label: string; cuenta?: number }[];
}) {
  return (
    <div className="w-full sm:w-auto">
      <Etiqueta>{etiqueta}</Etiqueta>
      <div role="group" aria-label={etiqueta} className="flex h-11 rounded-xl border border-ink-200 bg-white p-1">
        {opciones.map((o) => {
          const sel = o.value === valor;
          return (
            <button key={String(o.value)} type="button" aria-pressed={sel} onClick={() => onCambiar(o.value)}
              className={`flex-1 min-w-0 sm:flex-none px-1.5 sm:px-3.5 rounded-lg text-[13px] sm:text-sm font-bold whitespace-nowrap transition ${sel ? "bg-azul-600 text-white" : "text-ink-600 hover:text-azul-600"}`}>
              {o.label}
              {o.cuenta != null && <span className={`ml-0.5 sm:ml-1 ${sel ? "text-white/80" : "text-ink-400"}`}>({o.cuenta})</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface OpcionTorneo {
  id: string;
  nombre: string;
  estado?: string;
  /** Texto al final de la opción, p. ej. "3 atrasadas" */
  detalle?: string;
}

const GRUPOS_TORNEO: { titulo: string; estados: string[] }[] = [
  { titulo: "En curso", estados: ["en_curso"] },
  { titulo: "Por iniciar", estados: ["configuracion", "inscripciones"] },
  { titulo: "Terminados", estados: ["finalizado", "cancelado"] },
];

/**
 * Filtro de torneo: mismo combo en Calendario, Ficha Arbitral y Estadísticas.
 * Con torneos de varios estados los agrupa (en curso, por iniciar, terminados).
 * Sin `onCambiar` navega con `?torneo=<id>` en la misma página.
 */
export function FiltroTorneo({ torneos, valor, onCambiar, todos }: {
  torneos: OpcionTorneo[];
  valor: string;
  onCambiar?: (id: string) => void;
  /** Agrega "Todos los torneos" (valor vacío) con su detalle */
  todos?: { detalle?: string };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const cambiar = (id: string) => {
    if (onCambiar) return onCambiar(id);
    const q = new URLSearchParams(params.toString());
    q.set("torneo", id);
    router.push(`${pathname}?${q.toString()}`);
  };
  const texto = (nombre: string, detalle?: string) => (detalle ? `${nombre} · ${detalle}` : nombre);
  const opcion = (o: OpcionTorneo) => <option key={o.id} value={o.id}>{texto(o.nombre, o.detalle)}</option>;
  const agrupar = new Set(torneos.map((t) => t.estado)).size > 1 && torneos.every((t) => t.estado);
  const conocidos = GRUPOS_TORNEO.flatMap((g) => g.estados);
  return (
    <FiltroSelect etiqueta="Torneo" valor={valor} onCambiar={cambiar} ancho="lg" activo={false}>
      {todos && <option value="">{texto("Todos los torneos", todos.detalle)}</option>}
      {agrupar ? (
        <>
          {GRUPOS_TORNEO.map((g) => {
            const de = torneos.filter((t) => g.estados.includes(t.estado!));
            return de.length > 0 && <optgroup key={g.titulo} label={g.titulo}>{de.map(opcion)}</optgroup>;
          })}
          {torneos.filter((t) => !conocidos.includes(t.estado!)).map(opcion)}
        </>
      ) : torneos.map(opcion)}
    </FiltroSelect>
  );
}
