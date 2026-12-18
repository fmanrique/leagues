"use client";
/**
 * Acciones masivas en listas del panel (Jugadores, Equipos, Árbitros, Canchas):
 * casillas de selección, barra de acciones y ventana de confirmación con la
 * lista de afectados.
 */
import { useActionState, useEffect, useMemo, useState, type ReactNode } from "react";
import { Icono, type NombreIcono } from "@/components/Icono";
import { Modal, FormError } from "@/components/admin/ui";

export type EstadoMasivo = { error?: string; ok?: boolean; mensaje?: string };
export type AccionServidorMasiva = (prev: EstadoMasivo, formData: FormData) => Promise<EstadoMasivo>;

/** Selección de filas. Solo cuentan las que siguen visibles con el filtro actual. */
export function useSeleccion<T extends { id: string }>(filtradas: T[], pagina: T[]) {
  const [sel, setSel] = useState<Set<string>>(() => new Set());
  const seleccionados = useMemo(() => filtradas.filter((x) => sel.has(x.id)), [filtradas, sel]);
  const paginaIds = pagina.map((x) => x.id);
  const paginaMarcada = paginaIds.length > 0 && paginaIds.every((id) => sel.has(id));
  const paginaParcial = !paginaMarcada && paginaIds.some((id) => sel.has(id));
  const marcar = (ids: string[], on: boolean) =>
    setSel((prev) => {
      const n = new Set(prev);
      for (const id of ids) { if (on) n.add(id); else n.delete(id); }
      return n;
    });
  return {
    sel, setSel, seleccionados, marcar,
    marcada: (id: string) => sel.has(id),
    limpiar: () => setSel(new Set()),
    todas: () => marcar(filtradas.map((x) => x.id), true),
    paginaMarcada, paginaParcial,
    marcarPagina: (on: boolean) => marcar(paginaIds, on),
    total: filtradas.length,
  };
}
export type Seleccion = ReturnType<typeof useSeleccion>;

const casillaCls = "w-4 h-4 accent-azul-600 cursor-pointer align-middle";

/** Celda de encabezado con la casilla que marca la página. */
export function ThCasilla({ s }: { s: Seleccion }) {
  return (
    <th className="w-10 pl-4 pr-0 py-3">
      <input
        type="checkbox"
        aria-label="Seleccionar todos los de esta página"
        checked={s.paginaMarcada}
        ref={(el) => { if (el) el.indeterminate = s.paginaParcial; }}
        onChange={(e) => s.marcarPagina(e.target.checked)}
        className={casillaCls}
      />
    </th>
  );
}

/** Celda con la casilla de una fila. */
export function TdCasilla({ s, id, nombre }: { s: Seleccion; id: string; nombre: string }) {
  return (
    <td className="w-10 pl-4 pr-0 py-3">
      <input
        type="checkbox"
        aria-label={`Seleccionar ${nombre}`}
        checked={s.marcada(id)}
        onChange={(e) => s.marcar([id], e.target.checked)}
        className={casillaCls}
      />
    </td>
  );
}

/** Clase para resaltar una fila seleccionada. */
export const filaCls = (marcada: boolean) =>
  `transition-colors ${marcada ? "bg-azul-600/5" : "hover:bg-ink-50/60"}`;

export interface BotonMasivo<A extends string> { accion: A; label: string; icono: NombreIcono; peligro?: boolean }

export const BOTONES_BASICOS = {
  activar: { accion: "activar", label: "Activar", icono: "activar" },
  desactivar: { accion: "desactivar", label: "Desactivar", icono: "desactivar" },
  eliminar: { accion: "eliminar", label: "Eliminar", icono: "papelera", peligro: true },
} as const;

/** Barra oscura con el conteo y las acciones; solo aparece con algo seleccionado. */
export function BarraMasiva<A extends string>({ s, filtrando, botones, onAccion }: {
  s: Seleccion; filtrando: boolean; botones: readonly BotonMasivo<A>[]; onAccion: (a: A) => void;
}) {
  const n = s.seleccionados.length;
  if (n === 0) return null;
  return (
    <div className="sticky top-16 z-20 mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-ink-900 text-white px-4 py-3 shadow-lg">
      <p className="text-sm">
        <strong>{n}</strong> seleccionado{n === 1 ? "" : "s"}
        {n < s.total && (
          <button onClick={s.todas} className="ml-3 font-semibold text-lima-400 hover:text-lima-300 underline-offset-2 hover:underline">
            Seleccionar los {s.total}{filtrando ? " del filtro" : ""}
          </button>
        )}
        <button onClick={s.limpiar} className="ml-3 font-semibold text-white/70 hover:text-white">
          Quitar selección
        </button>
      </p>
      <div className="flex flex-wrap gap-2 sm:ml-auto">
        {botones.map((b) => (
          <button key={b.accion} onClick={() => onAccion(b.accion)}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-white/20 px-3 py-1.5 text-sm font-semibold transition-colors ${
              b.peligro ? "text-red-300 hover:bg-red-500/20 hover:text-red-200" : "hover:bg-white/15"}`}>
            <Icono nombre={b.icono} className="text-base" /> {b.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export interface ItemMasivo { id: string; nombre: string; detalle?: string; marca?: ReactNode; avatar?: ReactNode }

/**
 * Ventana de confirmación: lista a quiénes afecta y envía `accion` + `ids` a la
 * server action. `afectados` = cuántos cambiarán de verdad (0 deshabilita).
 */
export function ConfirmarMasiva({
  titulo, intro, accion, items, action, afectados, boton, peligro = false,
  extra, campos, deshabilitado = false, quedan = [], onClose, onDone,
}: {
  titulo: string; intro: ReactNode; accion: string; items: ItemMasivo[];
  action: AccionServidorMasiva; afectados: number; boton: string; peligro?: boolean;
  /** Avisos bajo la lista */
  extra?: ReactNode;
  /** Campos adicionales del formulario (p. ej. equipo destino) */
  campos?: ReactNode;
  deshabilitado?: boolean;
  /** Ids que siguen seleccionados al terminar (p. ej. los que no se pudieron eliminar) */
  quedan?: string[];
  onClose: () => void; onDone: (mensaje: string, quedan: string[]) => void;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  useEffect(() => {
    if (state.ok) onDone(state.mensaje ?? "Listo.", quedan);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const MAX = 8;
  return (
    <Modal open onClose={onClose} title={titulo}>
      <form action={formAction} className="space-y-4">
        <input type="hidden" name="accion" value={accion} />
        {items.map((x) => <input key={x.id} type="hidden" name="ids" value={x.id} />)}
        <p className="text-sm text-ink-700">{intro}</p>
        {items.length > 0 && <ul className="max-h-48 overflow-y-auto rounded-xl border border-ink-200 divide-y divide-ink-100 text-sm">
          {items.slice(0, MAX).map((x) => (
            <li key={x.id} className="flex items-center gap-2 px-3 py-2">
              {x.avatar}
              <span className="flex-1 truncate font-semibold text-ink-900">{x.nombre}</span>
              {x.detalle && <span className="text-xs text-ink-500 truncate">{x.detalle}</span>}
              {x.marca}
            </li>
          ))}
          {items.length > MAX && <li className="px-3 py-2 text-xs text-ink-500">y {items.length - MAX} más…</li>}
        </ul>}
        {campos}
        {extra}
        <FormError error={state.error} />
        <div className="flex justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl border border-ink-200 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={pending || afectados === 0 || deshabilitado}
            className={`rounded-xl px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50 ${peligro ? "bg-red-600 hover:bg-red-700" : "bg-azul-600 hover:bg-azul-700"}`}
          >
            {pending ? "Procesando…" : `${boton}${afectados > 0 ? ` (${afectados})` : ""}`}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Aviso estándar para activar/desactivar: cuántos ya estaban así. */
export function AvisoSinCambio({ n, estado }: { n: number; estado: string }) {
  if (!n) return null;
  return <p className="text-xs text-ink-500">{n} ya {n === 1 ? "está" : "están"} {estado} y no {n === 1 ? "cambia" : "cambian"}.</p>;
}

/** Aviso verde con el resultado de la última acción. */
export function AvisoResultado({ mensaje, onClose }: { mensaje: string | null; onClose: () => void }) {
  if (!mensaje) return null;
  return (
    <div role="status" className="flex items-center justify-between gap-3 bg-lima-500/15 border border-lima-600/40 rounded-xl px-4 py-3 mb-4 text-sm font-semibold text-lima-900">
      <p><Icono nombre="check" className="mr-1" />{mensaje}</p>
      <button onClick={onClose} className="font-semibold text-ink-500 hover:text-ink-800" aria-label="Cerrar aviso"><Icono nombre="cerrar" className="text-lg" /></button>
    </div>
  );
}
