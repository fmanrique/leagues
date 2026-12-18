"use client";
import { Icono } from "@/components/Icono";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

export interface TorneoCard {
  id: string;
  nombre: string;
  estado: string;
  meta: string; // "Varonil · Fútbol 11 · desde 10 Ene 2026"
}

/**
 * Selector de torneo bajo el header. Para que escale con muchos torneos:
 * sólo muestra los EN CURSO + acceso al archivo completo en /torneos. Si se
 * está viendo un torneo finalizado (desde el archivo), su tarjeta se antepone
 * para no perder el contexto.
 *
 * Carrusel: 4 por vista en computadora, 2 en tableta y 1 (asomando la
 * siguiente) en celular; flechas solo si no caben, sin barra de scroll, y al
 * entrar abre en la "página" que contiene el torneo seleccionado.
 */
export default function TorneoCards({ torneos, defaultTorneoId, slug }: {
  torneos: TorneoCard[];
  defaultTorneoId: string | null;
  slug: string;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const actual = searchParams.get("torneo") ?? defaultTorneoId;

  const enCurso = torneos.filter((t) => t.estado === "en_curso");
  const viendo = torneos.find((t) => t.id === actual);
  const visibles = [...enCurso];
  if (viendo && !visibles.some((t) => t.id === viendo.id)) visibles.unshift(viendo);

  const hayMas = torneos.length > visibles.length;

  const pista = useRef<HTMLDivElement>(null);
  // desborda: no caben todas → se muestran las flechas (en su propio espacio,
  // dentro del ancho de la página); antes/despues: si hay hacia dónde moverse
  const [flechas, setFlechas] = useState({ desborda: false, antes: false, despues: false });
  const medir = useCallback(() => {
    const el = pista.current;
    if (!el) return;
    setFlechas({
      desborda: el.scrollWidth > el.clientWidth + 4,
      antes: el.scrollLeft > 4,
      despues: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    });
  }, []);

  // Al entrar (o cambiar de torneo desde fuera): abre en la página del
  // torneo seleccionado, sin animación
  const indiceActual = visibles.findIndex((t) => t.id === actual);
  useLayoutEffect(() => {
    const el = pista.current;
    if (!el) return;
    const tarjetas = [...el.children] as HTMLElement[];
    const activa = tarjetas[indiceActual];
    if (!activa) return medir();
    const visible = activa.offsetLeft >= el.scrollLeft && activa.offsetLeft + activa.offsetWidth <= el.scrollLeft + el.clientWidth + 1;
    if (!visible) {
      const porPagina = Math.max(1, Math.round(el.clientWidth / (tarjetas[0].offsetWidth || 1)));
      const inicio = tarjetas[Math.floor(indiceActual / porPagina) * porPagina];
      // "instant": la pista tiene scroll-smooth y aquí no se quiere animación
      el.scrollTo({ left: inicio.offsetLeft - tarjetas[0].offsetLeft, behavior: "instant" });
    }
    medir();
  }, [indiceActual, medir]);
  useEffect(() => {
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [medir]);

  const mover = (dir: 1 | -1) => {
    const el = pista.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth, behavior: "smooth" });
  };

  // Con un solo torneo y sin archivo, el selector no aporta nada
  // La ficha del jugador abarca todos los torneos: ahí no hay torneo que elegir
  if (/^\/[^/]+\/jugadores\//.test(pathname)) return null;
  if (visibles.length <= 1 && !hayMas) return null;

  return (
    <nav className="mb-8" aria-label="Torneos de la liga">
      {hayMas && (
        <div className="flex justify-end mb-2">
          <Link href={`/${slug}/torneos`} className="text-sm font-bold hover:underline" style={{ color: "var(--lg-primario)" }}>
            Todos los torneos ({torneos.length}) <Icono nombre="flecha-der" />
          </Link>
        </div>
      )}
      <div className="flex items-center gap-2">
        {flechas.desborda && <Flecha dir={-1} activa={flechas.antes} onClick={() => mover(-1)} />}
        <div
          ref={pista}
          onScroll={medir}
          className="flex-1 min-w-0 flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden py-1"
        >
          {visibles.map((t) => {
            const activo = t.id === actual;
            return (
              <Link
                key={t.id}
                href={`${pathname}?torneo=${t.id}`}
                scroll={false}
                aria-current={activo ? "true" : undefined}
                className={`snap-start shrink-0 basis-[85%] sm:basis-[calc((100%-12px)/2)] lg:basis-[calc((100%-36px)/4)] min-w-0 rounded-xl bg-white p-3.5 pl-4 border-l-4 transition-all ${
                  activo
                    ? "border shadow-md"
                    : "border border-ink-200 border-l-ink-200 shadow-sm hover:shadow-md hover:border-l-ink-400"
                }`}
                style={
                  activo
                    ? ({ borderColor: "var(--lg-primario)", borderLeftWidth: 4 } as CSSProperties)
                    : undefined
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-bold text-ink-900 text-sm leading-snug truncate">{t.nombre}</h3>
                  {activo ? (
                    <span
                      className="flex-shrink-0 text-[11px] font-bold text-white rounded-full px-2 py-0.5"
                      style={{ backgroundColor: "var(--lg-primario)" }}
                    >
                      Viendo <Icono nombre="check" />
                    </span>
                  ) : (
                    <span className="flex-shrink-0 text-[11px] font-bold rounded-full px-2 py-0.5 bg-ink-100 text-ink-600">
                      {t.estado === "finalizado" ? "Finalizado" : "En curso"}
                    </span>
                  )}
                </div>
                <p className="text-xs text-ink-500 mt-1 truncate">{t.meta}</p>
              </Link>
            );
          })}
        </div>
        {flechas.desborda && <Flecha dir={1} activa={flechas.despues} onClick={() => mover(1)} />}
      </div>
    </nav>
  );
}

function Flecha({ dir, activa, onClick }: { dir: 1 | -1; activa: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!activa}
      aria-label={dir === 1 ? "Ver más torneos" : "Ver torneos anteriores"}
      className="shrink-0 w-9 h-9 rounded-full bg-white border border-ink-200 shadow-md flex items-center justify-center text-ink-700 hover:text-ink-900 hover:shadow-lg transition disabled:opacity-30 disabled:shadow-none disabled:cursor-default"
    >
      <svg viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={dir === 1 ? "M8 4l6 6-6 6" : "M12 4l-6 6 6 6"} />
      </svg>
    </button>
  );
}
