"use client";
import { LETRAS_GRUPO, MIN_POR_GRUPO } from "./GruposTorneo";

const OPCIONES = [
  { grupos: false, titulo: "Todos contra todos", texto: "Una sola tabla: cada equipo juega contra todos los demás." },
  { grupos: true, titulo: "Fase de grupos", texto: "Cada grupo juega su propio todos contra todos y tiene su propia tabla. Al terminar puedes armar la eliminatoria." },
];

/**
 * Formato del torneo, antes de agregar equipos: todos contra todos o fase de
 * grupos y cuántos. Envía numGrupos (0 = sin grupos).
 */
export default function FormatoTorneo({ num, bloqueado, onNum }: {
  num: number;
  /** Hay resultados: el formato ya no se puede cambiar */
  bloqueado: boolean;
  onNum: (num: number) => void;
}) {
  const conGrupos = num >= 2;
  return (
    <fieldset disabled={bloqueado} className="space-y-4 disabled:opacity-70">
      <legend className="sr-only">Formato del torneo</legend>
      <div className="grid sm:grid-cols-2 gap-3">
        {OPCIONES.map((o) => (
          <label key={o.titulo}
            className={`flex items-start gap-3 rounded-xl border border-ink-200 p-4 has-checked:border-azul-600 has-checked:bg-azul-600/5 has-focus-visible:ring-2 has-focus-visible:ring-azul-400 ${bloqueado ? "" : "cursor-pointer hover:border-azul-400"}`}>
            <input type="radio" name="tipoFormato" value={o.grupos ? "grupos" : "liga"} checked={conGrupos === o.grupos}
              onChange={() => onNum(o.grupos ? 2 : 0)} className="mt-1 w-4 h-4 accent-azul-600" />
            <span>
              <span className="block text-sm font-bold text-ink-900">{o.titulo}</span>
              <span className="block text-xs text-ink-500 mt-0.5">{o.texto}</span>
            </span>
          </label>
        ))}
      </div>
      {conGrupos && (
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
      {bloqueado && <p className="text-xs font-semibold text-ink-600">Ya hay resultados: el formato y los grupos no se pueden cambiar.</p>}
    </fieldset>
  );
}
