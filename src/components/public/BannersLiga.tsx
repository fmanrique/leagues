"use client";
import { useEffect, useState } from "react";
import { Icono } from "@/components/Icono";

interface Banner { id: string; imagenUrl: string; enlace: string | null }

const INTERVALO = 6000;

/**
 * Carrusel de banners de la liga (de 1 a 3), entre el nombre de la liga y el
 * menú. Avanza solo cada 6 s (se pausa con el mouse encima) y tiene puntos y
 * flechas para cambiar a mano.
 */
export default function BannersLiga({ banners }: { banners: Banner[] }) {
  const [actual, setActual] = useState(0);
  const [pausa, setPausa] = useState(false);
  const n = banners.length;

  useEffect(() => {
    if (n < 2 || pausa) return;
    const id = setInterval(() => setActual((i) => (i + 1) % n), INTERVALO);
    return () => clearInterval(id);
  }, [n, pausa]);

  if (!n) return null;
  const ir = (i: number) => setActual((i + n) % n);

  return (
    <div
      className="relative mb-3 rounded-xl overflow-hidden bg-black/10 aspect-[4/1] max-h-[200px] w-full group"
      onMouseEnter={() => setPausa(true)}
      onMouseLeave={() => setPausa(false)}
      aria-roledescription="carrusel"
    >
      {banners.map((b, i) => {
        const externo = b.enlace != null && /^https?:\/\//.test(b.enlace);
        const img = (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={b.imagenUrl} alt="" className="w-full h-full object-cover" loading={i === 0 ? "eager" : "lazy"} />
        );
        return (
          <div
            key={b.id}
            className={`absolute inset-0 transition-opacity duration-700 ${i === actual ? "opacity-100" : "opacity-0 pointer-events-none"}`}
            aria-hidden={i !== actual}
          >
            {b.enlace ? (
              <a href={b.enlace} {...(externo ? { target: "_blank", rel: "noopener noreferrer" } : {})} tabIndex={i === actual ? 0 : -1} className="block w-full h-full">
                {img}
              </a>
            ) : img}
          </div>
        );
      })}

      {n > 1 && (
        <>
          <button
            type="button"
            onClick={() => ir(actual - 1)}
            aria-label="Banner anterior"
            className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/40 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
          >
            <Icono nombre="flecha-izq" />
          </button>
          <button
            type="button"
            onClick={() => ir(actual + 1)}
            aria-label="Banner siguiente"
            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/40 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
          >
            <Icono nombre="flecha-der" />
          </button>
          <div className="absolute bottom-2 inset-x-0 flex justify-center gap-1.5">
            {banners.map((b, i) => (
              <button
                key={b.id}
                type="button"
                onClick={() => ir(i)}
                aria-label={`Banner ${i + 1} de ${n}`}
                aria-current={i === actual}
                className={`h-2 rounded-full transition-all ${i === actual ? "w-5 bg-white" : "w-2 bg-white/60 hover:bg-white/80"}`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
