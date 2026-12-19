"use client";
import { MAX_DIRECTA } from "@/lib/eliminatoria";
import { LETRAS_GRUPO, MIN_POR_GRUPO } from "./GruposTorneo";

export type TipoFormato = "liga" | "grupos" | "directa";

const OPCIONES: { tipo: TipoFormato; titulo: string; texto: string }[] = [
  { tipo: "liga", titulo: "Todos contra todos", texto: "Una sola tabla: cada equipo juega contra todos los demás." },
  { tipo: "grupos", titulo: "Fase de grupos", texto: "Cada grupo juega su propio todos contra todos y tiene su propia tabla. Al terminar puedes armar la eliminatoria." },
  { tipo: "directa", titulo: "Eliminación directa", texto: `Llave de juegos: quien gana avanza y quien pierde queda fuera. De 2 a ${MAX_DIRECTA} equipos.` },
];

/**
 * Formato del torneo, antes de agregar equipos: todos contra todos, fase de
 * grupos (y cuántos) o eliminación directa.
 */
export default function FormatoTorneo({ tipo, num, bloqueo, sinDirecta = false, onTipo, onNum }: {
  tipo: TipoFormato;
  num: number;
  /** Por qué ya no se puede cambiar el formato (null = sí se puede) */
  bloqueo: string | null;
  /** Ya tiene calendario: no puede pasar a eliminación directa */
  sinDirecta?: boolean;
  onTipo: (tipo: TipoFormato) => void;
  onNum: (num: number) => void;
}) {
  return (
    <fieldset disabled={bloqueo != null} className="space-y-4 disabled:opacity-70">
      <legend className="sr-only">Formato del torneo</legend>
      <div className="grid md:grid-cols-3 gap-3">
        {OPCIONES.map((o) => {
          const apagada = bloqueo != null || (o.tipo === "directa" && sinDirecta);
          return (
            <label key={o.tipo}
              className={`flex items-start gap-3 rounded-xl border border-ink-200 p-4 has-checked:border-azul-600 has-checked:bg-azul-600/5 has-focus-visible:ring-2 has-focus-visible:ring-azul-400 ${apagada ? "" : "cursor-pointer hover:border-azul-400"}`}>
              <input type="radio" name="tipoFormato" value={o.tipo} checked={tipo === o.tipo} disabled={apagada}
                onChange={() => onTipo(o.tipo)} className="mt-1 w-4 h-4 shrink-0 accent-azul-600" />
              <span>
                <span className="block text-sm font-bold text-ink-900">{o.titulo}</span>
                <span className="block text-xs text-ink-500 mt-0.5">{o.texto}</span>
                {o.tipo === "directa" && sinDirecta && !bloqueo && (
                  <span className="block text-xs font-semibold text-ink-600 mt-1">Este torneo ya tiene calendario: para jugar en llave, crea otro torneo.</span>
                )}
              </span>
            </label>
          );
        })}
      </div>
      {tipo === "grupos" && (
        <div>
          <p id="to-num-grupos" className="text-sm font-semibold text-ink-700 mb-1.5">¿Cuántos grupos?</p>
          <div role="group" aria-labelledby="to-num-grupos" className="flex flex-wrap gap-2">
            {LETRAS_GRUPO.slice(1).map((_, i) => i + 2).map((n) => (
              <button key={n} type="button" aria-pressed={num === n} onClick={() => onNum(n)}
                className={`w-11 h-11 rounded-xl border text-sm font-bold transition ${num === n
                  ? "bg-azul-600 border-azul-600 text-white" : "bg-white border-ink-200 text-ink-700 enabled:hover:border-azul-400"}`}>
                {n}
              </button>
            ))}
          </div>
          <p className="text-xs text-ink-500 mt-1.5">
            Necesitas al menos {num * MIN_POR_GRUPO} equipos ({MIN_POR_GRUPO} por grupo). Los agregas en la siguiente sección.
          </p>
        </div>
      )}
      {tipo === "directa" && !bloqueo && (
        <p className="text-xs text-ink-500">
          Al guardar el torneo se sortea la llave; ahí mismo puedes cambiar quién se enfrenta con quién en cada ronda antes de publicarla.
        </p>
      )}
      {bloqueo && <p className="text-xs font-semibold text-ink-600">{bloqueo}</p>}
    </fieldset>
  );
}
