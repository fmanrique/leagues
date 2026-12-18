import type { ReactNode } from "react";

/**
 * Íconos SVG de línea del sitio (en lugar de emojis, que cambian de aspecto
 * según el teléfono). Heredan el color del texto (currentColor) y se alinean
 * con el texto; el tamaño por defecto es 1em.
 */
export type NombreIcono =
  | "balon" | "trofeo" | "check" | "alerta" | "cerrar" | "video" | "play"
  | "flecha-der" | "flecha-izq" | "externo" | "bandera" | "compartir"
  | "usuario-mas" | "usuarios-mas" | "activar" | "desactivar" | "mover" | "papelera"
  | "mas" | "recargar" | "fusionar" | "imprimir" | "reloj" | "lapiz" | "ajustes" | "buscar";

const trazos: Record<NombreIcono, ReactNode> = {
  balon: (
    <>
      {/* Balón clásico: pentágono central, parches del borde y costuras de los hexágonos */}
      <circle cx="12" cy="12" r="10" strokeWidth={1.5} />
      <path fill="currentColor" stroke="none" d="M12.00 8.30 L15.52 10.86 L14.17 14.99 L9.83 14.99 L8.48 10.86z M12.00 4.70 L9.60 3.64 L9.41 2.34 A10 10 0 0 1 14.59 2.34 L14.40 3.64z M18.94 9.74 L19.21 7.14 L20.39 6.55 A10 10 0 0 1 21.99 11.48 L20.69 11.70z M16.29 17.91 L18.86 17.36 L19.77 18.29 A10 10 0 0 1 15.58 21.34 L14.98 20.18z M7.71 17.91 L9.02 20.18 L8.42 21.34 A10 10 0 0 1 4.23 18.29 L5.14 17.36z M5.06 9.74 L3.31 11.70 L2.01 11.48 A10 10 0 0 1 3.61 6.55 L4.79 7.14z" />
      <path strokeWidth={1.1} d="M12.00 8.30 L12.00 4.70 M14.40 3.64 L17.88 3.91 M9.60 3.64 L6.12 3.91 M15.52 10.86 L18.94 9.74 M20.69 11.70 L21.51 15.09 M19.21 7.14 L17.88 3.91 M14.17 14.99 L16.29 17.91 M14.98 20.18 L12.00 22.00 M18.86 17.36 L21.51 15.09 M9.83 14.99 L7.71 17.91 M5.14 17.36 L2.49 15.09 M9.02 20.18 L12.00 22.00 M8.48 10.86 L5.06 9.74 M4.79 7.14 L6.12 3.91 M3.31 11.70 L2.49 15.09" />
    </>
  ),
  trofeo: (
    <>
      <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0V4z" />
      <path d="M7 6H4.5a2.5 2.5 0 002.9 4M17 6h2.5a2.5 2.5 0 01-2.9 4" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  alerta: (
    <>
      <path d="M10.3 3.9L2.4 17.6A2 2 0 004.1 20.6h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" />
      <path d="M12 9.5v4M12 17h.01" />
    </>
  ),
  cerrar: <path d="M6 6l12 12M18 6L6 18" />,
  buscar: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  video: (
    <>
      <rect x="2.5" y="6" width="13" height="12" rx="2" />
      <path d="M15.5 10.5l6-3.5v10l-6-3.5" />
    </>
  ),
  play: <path d="M7 4.5v15l12.5-7.5L7 4.5z" fill="currentColor" />,
  "flecha-der": <path d="M5 12h14M13 6l6 6-6 6" />,
  "flecha-izq": <path d="M19 12H5M11 6l-6 6 6 6" />,
  externo: <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5" />,
  bandera: <path d="M5 21V4M5 4h11l-2 4 2 4H5" />,
  "usuario-mas": (
    <>
      <circle cx="9.5" cy="8" r="4" />
      <path d="M2.5 20.5a7 7 0 0114 0M19 8v6M16 11h6" />
    </>
  ),
  "usuarios-mas": (
    <>
      <circle cx="8" cy="8.5" r="3.5" />
      <path d="M1.5 20a6.5 6.5 0 0113 0M14.5 5.3a3.5 3.5 0 010 6.4M16.5 14.4a6.5 6.5 0 013 4.6" />
      <path d="M20 3v5M17.5 5.5h5" />
    </>
  ),
  activar: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.5l2.7 2.7L16 9.8" />
    </>
  ),
  desactivar: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M5.7 5.7l12.6 12.6" />
    </>
  ),
  mas: <path d="M12 5v14M5 12h14" />,
  recargar: <path d="M20 11a8 8 0 00-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0014.3 4.9L20 16M20 20v-4h-4" />,
  mover: <path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4" />,
  reloj: <path d="M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2" />,
  imprimir: <path d="M7 9V3h10v6M7 17H5a2 2 0 01-2-2v-4a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2h-2M7 14h10v7H7z" />,
  // Dos caminos que se unen en uno (fusionar registros)
  fusionar: <path d="M6 4v4a6 6 0 006 6 6 6 0 006-6V4M12 14v6M9 17l3 3 3-3" />,
  lapiz: <path d="M4 20h4L19 9a2.8 2.8 0 00-4-4L4 16v4zM13.5 6.5l4 4" />,
  // Controles deslizantes
  ajustes: <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4" />,
  papelera: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  compartir: (
    <>
      <circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" />
      <path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4" />
    </>
  ),
};

export function Icono({ nombre, className = "", titulo }: { nombre: NombreIcono; className?: string; titulo?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`inline-block shrink-0 w-[1em] h-[1em] align-[-0.125em] ${className}`}
      role={titulo ? "img" : undefined}
      aria-label={titulo}
      aria-hidden={titulo ? undefined : true}
    >
      {titulo && <title>{titulo}</title>}
      {trazos[nombre]}
    </svg>
  );
}

/** Tarjeta amarilla o roja (rectángulo de color). */
export function TarjetaIcono({ tipo, className = "" }: { tipo: "amarilla" | "roja" | string; className?: string }) {
  const roja = tipo === "roja";
  return (
    <span
      className={`inline-block shrink-0 w-[0.6em] h-[0.8em] rounded-[2px] align-[-0.05em] ${roja ? "bg-red-600" : "bg-amber-400"} ${className}`}
      role="img"
      aria-label={roja ? "Tarjeta roja" : "Tarjeta amarilla"}
    />
  );
}
