"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Icono } from "@/components/Icono";
import { JugadorFoto } from "@/components/public/shared";

export interface JugadorLista {
  id: string; nombre: string; numero: number | null; posicion: string; fotoUrl: string | null;
  equipoId: string; equipo: string; equipoColor: string; goles: number;
}

const POR_TANDA = 30;
/** Sin acentos ni mayúsculas: "jose" encuentra a "José". */
const plano = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function BuscadorJugadores({ slug, jugadores }: { slug: string; jugadores: JugadorLista[] }) {
  const [texto, setTexto] = useState("");
  const [equipo, setEquipo] = useState("");
  const [limite, setLimite] = useState(POR_TANDA);
  const equipos = useMemo(
    () => [...new Map(jugadores.map((j) => [j.equipoId, j.equipo]))].sort((a, b) => a[1].localeCompare(b[1], "es")),
    [jugadores]
  );
  const indice = useMemo(
    () => jugadores.map((j) => ({ j, t: plano(`${j.nombre} ${j.equipo} ${j.numero != null ? `#${j.numero} ${j.numero}` : ""}`) })),
    [jugadores]
  );
  const palabras = plano(texto).split(/\s+/).filter(Boolean);
  const resultados = indice
    .filter(({ j, t }) => (!equipo || j.equipoId === equipo) && palabras.every((p) => t.includes(p)))
    .map(({ j }) => j);
  const campo = "w-full rounded-xl border border-ink-200 bg-white px-4 py-3 text-base text-ink-900 outline-none focus:[border-color:var(--lg-primario)]";

  return (
    <div>
      <div className="grid sm:grid-cols-[1fr_260px] gap-2 mb-4">
        <input
          type="search" value={texto} aria-label="Buscar jugador" placeholder="Nombre, número o equipo…"
          onChange={(e) => { setTexto(e.target.value); setLimite(POR_TANDA); }} className={campo}
        />
        <select value={equipo} aria-label="Filtrar por equipo"
          onChange={(e) => { setEquipo(e.target.value); setLimite(POR_TANDA); }} className={campo}>
          <option value="">Todos los equipos</option>
          {equipos.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
        </select>
      </div>

      {resultados.length === 0 ? (
        <p className="text-ink-500 text-sm bg-white rounded-xl border border-ink-200 p-6 text-center">
          {jugadores.length ? "No encontramos jugadores con esa búsqueda" : "Aún no hay jugadores registrados"}
        </p>
      ) : (
        <>
          <p className="text-xs text-ink-500 mb-2" aria-live="polite">
            {resultados.length === 1 ? "1 jugador" : `${resultados.length} jugadores`}
          </p>
          <ul className="grid md:grid-cols-2 xl:grid-cols-3 gap-2 md:gap-3">
            {resultados.slice(0, limite).map((j) => (
              <li key={j.id}>
                <Link href={`/${slug}/jugadores/${j.id}`}
                  className="flex items-center gap-3 bg-white rounded-xl border border-ink-200 shadow-sm p-3 hover:shadow-md transition-shadow">
                  <JugadorFoto nombre={j.nombre} fotoUrl={j.fotoUrl} color={j.equipoColor} size={44} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-ink-900 leading-snug">
                      {j.numero != null && <span className="mr-1.5" style={{ color: "var(--lg-primario)" }}>#{j.numero}</span>}
                      {j.nombre}
                    </span>
                    <span className="block text-xs text-ink-500 truncate">{j.equipo}{j.posicion ? ` · ${j.posicion}` : ""}</span>
                  </span>
                  {j.goles > 0 && (
                    <span className="shrink-0 inline-flex items-center gap-1 text-sm font-bold text-ink-700" title="Goles en la liga">
                      <Icono nombre="balon" titulo="Goles" /> {j.goles}
                    </span>
                  )}
                  <Icono nombre="flecha-der" className="text-ink-300 shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
          {resultados.length > limite && (
            <button onClick={() => setLimite((n) => n + POR_TANDA)}
              className="mt-4 w-full rounded-xl border border-ink-200 bg-white py-3 text-sm font-bold text-ink-700 hover:bg-ink-50">
              Ver más ({resultados.length - limite})
            </button>
          )}
        </>
      )}
    </div>
  );
}
