"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

type IconoSeccion = "inicio" | "torneos" | "calendario" | "tabla" | "goleo" | "equipos" | "jugadores" | "rol" | "eliminatoria";

const tabs: { seg: string; label: string; icono: IconoSeccion }[] = [
  { seg: "", label: "Inicio", icono: "inicio" },
  { seg: "torneos", label: "Torneos", icono: "torneos" },
  { seg: "calendario", label: "Calendario", icono: "calendario" },
  { seg: "tabla", label: "Tabla", icono: "tabla" },
  { seg: "eliminatoria", label: "Eliminatoria", icono: "eliminatoria" },
  { seg: "goleo", label: "Goleo", icono: "goleo" },
  { seg: "equipos", label: "Equipos", icono: "equipos" },
  { seg: "jugadores", label: "Jugadores", icono: "jugadores" },
  { seg: "rol", label: "Rol de juegos", icono: "rol" },
];

export interface NavTorneos { torneoDefault: string | null; conEliminatoria: string[]; /** Eliminación directa: sin tabla */ directas: string[] }

/** Secciones con su link (conservando el torneo) y cuál está activa. */
function useSecciones(slug: string, { torneoDefault, conEliminatoria, directas }: NavTorneos) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const base = `/${slug}`;
  // El torneo seleccionado es el contexto: se conserva al cambiar de sección
  const torneo = searchParams.get("torneo");
  const query = torneo ? `?torneo=${torneo}` : "";
  // Solo si el torneo en contexto ya tiene su cuadro
  const eliminatoria = conEliminatoria.includes(torneo ?? torneoDefault ?? "");
  const directa = directas.includes(torneo ?? torneoDefault ?? "");
  return tabs.filter((t) => (t.seg !== "eliminatoria" || eliminatoria) && (t.seg !== "tabla" || !directa)).map((t) => {
    const href = t.seg ? `${base}/${t.seg}` : base;
    const active = t.seg ? pathname === href || pathname.startsWith(href + "/") : pathname === base;
    return { ...t, href: `${href}${query}`, active };
  });
}

/** Pestañas de secciones (tableta y computadora). */
export default function LigaNav({ slug, ...nav }: { slug: string } & NavTorneos) {
  const secciones = useSecciones(slug, nav);
  return (
    <nav className="hidden md:flex gap-1" aria-label="Secciones de la liga">
      {secciones.map((t) => (
        <Link
          key={t.seg}
          href={t.href}
          aria-current={t.active ? "page" : undefined}
          className={`whitespace-nowrap px-2 lg:px-3.5 py-2.5 text-[13px] lg:text-sm font-bold rounded-t-xl transition-colors
            ${t.active ? "bg-ink-50 text-ink-900" : "text-white/80 hover:text-white hover:bg-white/10"}`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

/**
 * Menú de secciones en celular: botón con la sección actual + ☰ que abre un
 * panel bajo el encabezado (el <header> debe ser `relative`).
 */
export function LigaMenuMovil({ slug, ...nav }: { slug: string } & NavTorneos) {
  const secciones = useSecciones(slug, nav);
  const actual = secciones.find((s) => s.active) ?? secciones[0];
  const [abierto, setAbierto] = useState(false);

  useEffect(() => {
    if (!abierto) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAbierto(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [abierto]);

  return (
    <div className="md:hidden ml-auto flex-shrink-0">
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
        aria-controls="menu-secciones"
        className="relative z-40 flex items-center gap-2 rounded-xl bg-white/15 hover:bg-white/25 pl-3 pr-2.5 py-2 text-sm font-bold text-white transition-colors"
      >
        <span className="max-w-[7.5rem] truncate">{actual.label}</span>
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" aria-hidden>
          {abierto ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
        <span className="sr-only">{abierto ? "Cerrar menú" : "Abrir menú de secciones"}</span>
      </button>

      {abierto && (
        <>
          {/* Fondo: tocar fuera cierra */}
          <div className="fixed inset-0 z-30 bg-ink-900/40" onClick={() => setAbierto(false)} aria-hidden />
          <nav
            id="menu-secciones"
            aria-label="Secciones de la liga"
            className="absolute left-0 right-0 top-full z-40 px-4 pt-2"
          >
            <ul className="bg-white rounded-2xl shadow-xl border border-ink-200 p-2 grid grid-cols-2 gap-1">
              {secciones.map((t) => (
                <li key={t.seg} className="last:odd:col-span-2">
                  <Link
                    href={t.href}
                    onClick={() => setAbierto(false)}
                    aria-current={t.active ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-bold transition-colors ${
                      t.active ? "text-white" : "text-ink-800 hover:bg-ink-50"
                    }`}
                    style={t.active ? { backgroundColor: "var(--lg-primario)" } : undefined}
                  >
                    <Icono nombre={t.icono} activo={t.active} />
                    {t.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </>
      )}
    </div>
  );
}

function Icono({ nombre, activo }: { nombre: IconoSeccion; activo: boolean }) {
  const d: Record<IconoSeccion, React.ReactNode> = {
    inicio: <><path d="M4 11l8-7 8 7" /><path d="M6 10v10h12V10" /></>,
    torneos: <><path d="M8 4h8v5a4 4 0 01-8 0V4z" /><path d="M8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4M12 13v4M9 20h6" /></>,
    calendario: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></>,
    tabla: <><path d="M5 6h14M5 12h14M5 18h14" /><path d="M9 6v12" /></>,
    goleo: <><circle cx="12" cy="12" r="8" /><path d="M12 8l3 2.2-1.1 3.6h-3.8L9 10.2 12 8z" /></>,
    equipos: <><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z" /></>,
    jugadores: <><circle cx="12" cy="8" r="4" /><path d="M4 20c1.2-3.6 4.3-5.5 8-5.5s6.8 1.9 8 5.5" /></>,
    eliminatoria: <><path d="M4 5h5v5h5M4 15h5v-5M14 10h6M4 20h5" /></>,
    rol: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M8 15l3-3 2 2 3-4" /></>,
  };
  return (
    <svg viewBox="0 0 24 24" className={`w-5 h-5 flex-shrink-0 ${activo ? "" : "text-ink-400"}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {d[nombre]}
    </svg>
  );
}
