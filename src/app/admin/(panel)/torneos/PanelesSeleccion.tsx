"use client";
import { useMemo, useState, type DragEvent, type ReactNode } from "react";
import { inputCls, TeamBadge } from "@/components/admin/ui";
import { Icono } from "@/components/Icono";

export interface ItemPanel {
  id: string; nombre: string; color?: string;
  /** Etiqueta chica junto al nombre (p. ej. horario fijo) */
  etiqueta?: ReactNode;
}

/** Columna de la derecha: una sola ("En el torneo") o una por grupo. */
export interface ZonaPanel {
  id: string; titulo: ReactNode; ids: string[];
  vacio?: string;
}

const MIME = "application/x-item-torneo";

/**
 * Selector de dos paneles: a la izquierda los disponibles (buscador, +,
 * "Agregar los N" y botón para crear uno nuevo); a la derecha una o varias
 * zonas con los elegidos. Todo se puede arrastrar: de disponibles a una zona
 * (agrega), entre zonas (mueve) y de regreso a disponibles (quita). En celular
 * no hay arrastrar: se usa +, × y lo que traiga `acciones` (p. ej. el selector
 * de grupo).
 */
export default function PanelesSeleccion({
  items, seleccion, zonas, tituloDisponibles, nuevo, vacioTotal, buscar = "Buscar…",
  onAgregar, onQuitar, onMover, acciones, columnasZona = 1,
}: {
  items: ItemPanel[];
  seleccion: string[];
  zonas: ZonaPanel[];
  tituloDisponibles: string;
  /** Botón para crear uno nuevo sin salir de la pantalla */
  nuevo?: { label: string; onClick: () => void };
  /** Texto cuando no hay ninguno registrado */
  vacioTotal: string;
  buscar?: string;
  /** zona: a dónde se soltó (undefined = clic en +) */
  onAgregar: (ids: string[], zona?: string) => void;
  onQuitar: (id: string) => void;
  /** Mover entre zonas; sin esto no se puede (p. ej. grupos bloqueados) */
  onMover?: (id: string, zona: string) => void;
  /** Controles extra de un elegido (antes del botón quitar) */
  acciones?: (id: string, zona: string) => ReactNode;
  /** Columnas de chips dentro de cada zona (sm y arriba) */
  columnasZona?: 1 | 2;
}) {
  const [filtro, setFiltro] = useState("");
  const [sobre, setSobre] = useState<string | null>(null);
  const porId = useMemo(() => new Map(items.map((e) => [e.id, e])), [items]);
  const q = filtro.trim().toLowerCase();
  const disponibles = items.filter((e) => !seleccion.includes(e.id));
  const visibles = disponibles.filter((e) => !q || e.nombre.toLowerCase().includes(q));

  const arrastrar = (id: string) => (e: DragEvent) => {
    e.dataTransfer.setData(MIME, id);
    e.dataTransfer.setData("text/plain", porId.get(id)?.nombre ?? id);
    e.dataTransfer.effectAllowed = "move";
  };
  const zona = (z: string) => ({
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(MIME)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (sobre !== z) setSobre(z);
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre(null);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setSobre(null);
      const id = e.dataTransfer.getData(MIME);
      if (!id || !porId.has(id)) return;
      if (z === "__disponibles") { if (seleccion.includes(id)) onQuitar(id); return; }
      if (seleccion.includes(id)) onMover?.(id, z);
      else onAgregar([id], z);
    },
  });
  const resaltado = (z: string) => (sobre === z ? "ring-2 ring-azul-500 bg-azul-600/5" : "");

  const chip = (id: string, controles: ReactNode) => {
    const e = porId.get(id);
    if (!e) return null;
    return (
      <li key={id} draggable onDragStart={arrastrar(id)}
        className="flex items-center gap-2 rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-sm text-ink-800 shadow-sm cursor-grab active:cursor-grabbing">
        <span aria-hidden className="text-ink-300 select-none leading-none hidden sm:inline">⋮⋮</span>
        <TeamBadge nombre={e.nombre} color={e.color ?? "#024BCD"} size={22} />
        <span className="flex-1 min-w-0 truncate font-semibold">{e.nombre}</span>
        {e.etiqueta}
        {controles}
      </li>
    );
  };

  return (
    <div className="grid lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] gap-4 items-start">
      {/* Disponibles */}
      <section {...zona("__disponibles")}
        className={`order-2 lg:order-none rounded-xl border border-ink-200 bg-ink-50 p-3 transition ${resaltado("__disponibles")}`}>
        <div className="flex items-center justify-between gap-2 mb-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-ink-500">{tituloDisponibles} ({disponibles.length})</h4>
          {nuevo && (
            <button type="button" onClick={nuevo.onClick}
              className="inline-flex items-center gap-1 text-xs font-bold text-azul-600 hover:text-azul-800">
              <Icono nombre="mas" /> {nuevo.label}
            </button>
          )}
        </div>
        <input
          type="search" value={filtro} onChange={(e) => setFiltro(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
          placeholder={buscar} aria-label={buscar} className={`${inputCls} mb-2`}
        />
        {visibles.length > 1 && (
          <button type="button" onClick={() => onAgregar(visibles.map((e) => e.id))}
            className="mb-2 text-xs font-semibold text-azul-600 hover:text-azul-800">
            Agregar {q ? `los ${visibles.length} que coinciden` : `los ${visibles.length}`}
          </button>
        )}
        <ul className="space-y-1.5 max-h-72 lg:max-h-[420px] overflow-y-auto pr-1">
          {visibles.map((e) => chip(e.id, (
            <button type="button" onClick={() => onAgregar([e.id])} aria-label={`Agregar ${e.nombre}`}
              className="rounded-md bg-azul-600 p-1 text-white hover:bg-azul-700">
              <Icono nombre="mas" />
            </button>
          )))}
          {items.length === 0 && <li className="text-xs text-ink-400 py-2">{vacioTotal}</li>}
          {items.length > 0 && disponibles.length === 0 && <li className="text-xs text-ink-400 py-2">Ya están todos agregados.</li>}
          {disponibles.length > 0 && visibles.length === 0 && <li className="text-xs text-ink-400 py-2">Nada coincide con “{filtro}”.</li>}
        </ul>
        <p className="hidden lg:block text-[11px] text-ink-400 mt-2">Arrastra a la derecha para agregar, o de regreso aquí para quitar.</p>
      </section>

      {/* Elegidos: una zona o una por grupo */}
      <div className={`order-1 lg:order-none grid gap-3 ${zonas.length > 1 ? "sm:grid-cols-2" : ""}`}>
        {zonas.map((z) => (
          <section key={z.id} {...zona(z.id)}
            className={`rounded-xl border-2 border-dashed border-ink-200 p-3 ${zonas.length > 1 ? "min-h-32" : "min-h-40"} transition ${resaltado(z.id)}`}>
            <h4 className="text-xs font-bold uppercase tracking-wider text-ink-600 mb-2">{z.titulo}</h4>
            {z.ids.length === 0 ? (
              <p className="text-sm text-ink-400 py-6 text-center">{z.vacio ?? "Agrega con ＋ o arrastra aquí."}</p>
            ) : (
              <ul className={`grid gap-1.5 ${columnasZona === 2 && zonas.length === 1 ? "sm:grid-cols-2" : ""}`}>
                {z.ids.map((id) => chip(id, <>
                  {acciones?.(id, z.id)}
                  <button type="button" onClick={() => onQuitar(id)} aria-label={`Quitar ${porId.get(id)?.nombre}`}
                    className="rounded-md p-1 text-ink-400 hover:bg-red-50 hover:text-red-600">
                    <Icono nombre="cerrar" />
                  </button>
                </>))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
