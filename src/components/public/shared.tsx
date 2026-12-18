import { Icono } from "@/components/Icono";
import Image from "next/image";
import Link from "next/link";
import { fmtFechaCorta, fmtFechaLarga } from "@/lib/format";
import { ESTADO_PARTIDO, estadoInfo } from "@/lib/labels";
import type { EventosPartido } from "@/lib/public-data";
import { etiquetaJornada, ladoGanador, marcadorPenales } from "@/lib/eliminatoria";

// Re-export para las páginas públicas que los importaban de aquí
export { fmtFechaCorta, fmtFechaLarga };

export interface EquipoPublico {
  id: string; nombre: string; colorLocal: string; logoUrl?: string | null;
}

/** Escudo del equipo: logo real o iniciales sobre su color. */
export function TeamMark({ equipo, size = 32 }: { equipo: EquipoPublico; size?: number }) {
  if (equipo.logoUrl) {
    return (
      <Image
        src={equipo.logoUrl}
        alt=""
        width={size}
        height={size}
        unoptimized
        className="rounded-full object-contain flex-shrink-0 bg-white"
        style={{ width: size, height: size }}
      />
    );
  }
  const initials = equipo.nombre.split(" ").map((w) => w[0]).join("").substring(0, 2).toUpperCase();
  return (
    <span
      className="rounded-full inline-flex items-center justify-center font-bold text-white flex-shrink-0"
      style={{ width: size, height: size, backgroundColor: equipo.colorLocal, fontSize: size * 0.36 }}
    >
      {initials}
    </span>
  );
}

export interface PartidoPublico {
  id: string; jornada: number; fecha: string; hora: string; estado: string;
  golesLocal: number | null; golesVisitante: number | null;
  cancha: string | null;
  /** Grupo del partido (fase de grupos) */
  grupo?: string | null;
  /** Eliminatoria: ronda y penales */
  ronda?: string | null; penalesLocal?: number | null; penalesVisitante?: number | null;
  local: EquipoPublico; visitante: EquipoPublico;
}

/** Nombre de equipo: link a su página si hay slug de liga (conserva el torneo en contexto). */
function NombreEquipo({ slug, torneoId, equipo, className }: {
  slug?: string; torneoId?: string; equipo: EquipoPublico; className: string;
}) {
  if (!slug) return <span className={className}>{equipo.nombre}</span>;
  return (
    <Link
      href={`/${slug}/equipos/${equipo.id}${torneoId ? `?torneo=${torneoId}` : ""}`}
      className={`${className} hover:underline`}
    >
      {equipo.nombre}
    </Link>
  );
}

/** Tarjeta de partido pública (marcador o programación). */
export function MatchCard({ p, slug, torneoId, destacado = false, videoUrl, pendiente = false, nota, eventos }: {
  p: PartidoPublico; slug?: string; torneoId?: string; destacado?: boolean;
  /** Goleadores y tarjetas: se muestran bajo cada equipo si el partido ya tiene resultado */
  eventos?: EventosPartido;
  videoUrl?: string | null; // link al video en DE-SPORTS (disponible ~1 semana)
  pendiente?: boolean; // ya se jugó pero la liga no ha capturado el resultado
  nota?: string; // etiqueta extra en el encabezado (p. ej. "Adelantado")
}) {
  const jugado = p.estado === "finalizado";
  const gana = jugado ? ladoGanador(p) : null;
  return (
    <article
      className={`bg-white rounded-xl border border-ink-200 p-4 ${destacado ? "shadow-md" : "shadow-sm"}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-ink-500 mb-3">
        <span className="min-w-0">
          {p.grupo && <strong className="text-ink-700">Grupo {p.grupo} · </strong>}
          {p.ronda ? <strong className="text-ink-700">{etiquetaJornada(p)}</strong> : etiquetaJornada(p)} · {fmtFechaCorta(p.fecha)} · {p.hora}{p.cancha ? ` · ${p.cancha}` : ""}
          {nota && <strong className="ml-1.5 text-ink-700">· {nota}</strong>}
        </span>
        {!jugado && pendiente ? (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
            Resultado pendiente
          </span>
        ) : jugado ? (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold text-white" style={{ backgroundColor: "var(--lg-primario)" }}>
            {(p.ronda ? null : estadoInfo(ESTADO_PARTIDO, p.estado).corto) ?? estadoInfo(ESTADO_PARTIDO, p.estado).label}
          </span>
        ) : p.estado === "programado" ? (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-ink-100 text-ink-600">
            {estadoInfo(ESTADO_PARTIDO, p.estado).corto}
          </span>
        ) : p.estado === "cancelado" ? (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-700">
            {estadoInfo(ESTADO_PARTIDO, p.estado).label}
          </span>
        ) : (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700">
            {estadoInfo(ESTADO_PARTIDO, p.estado).corto ?? estadoInfo(ESTADO_PARTIDO, p.estado).label}
          </span>
        )}
      </div>
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <TeamMark equipo={p.local} size={34} />
          <NombreEquipo
            slug={slug}
            torneoId={torneoId}
            equipo={p.local}
            className={`text-sm leading-tight line-clamp-2 break-words ${gana === "local" ? "font-bold text-ink-900" : "font-semibold text-ink-700"}`}
          />
        </div>
        <div className="flex-shrink-0 text-center min-w-16">
          {jugado ? (
            <>
              <span className="brand-title text-xl text-ink-900">{p.golesLocal} - {p.golesVisitante}</span>
              {marcadorPenales(p) && <span className="block text-[11px] font-bold text-ink-500">Penales {marcadorPenales(p)}</span>}
            </>
          ) : (
            <span className="text-xs font-bold text-ink-400 uppercase">vs</span>
          )}
        </div>
        <div className="flex items-center gap-2.5 flex-1 min-w-0 justify-end">
          <NombreEquipo
            slug={slug}
            torneoId={torneoId}
            equipo={p.visitante}
            className={`text-sm leading-tight line-clamp-2 break-words text-right ${gana === "visitante" ? "font-bold text-ink-900" : "font-semibold text-ink-700"}`}
          />
          <TeamMark equipo={p.visitante} size={34} />
        </div>
      </div>
      {jugado && eventos && (
        <div className="mt-2 grid grid-cols-2 gap-3 text-xs text-ink-600">
          <EventosEquipo eventos={eventos} equipoId={p.local.id} goles={p.golesLocal ?? 0} />
          <EventosEquipo eventos={eventos} equipoId={p.visitante.id} goles={p.golesVisitante ?? 0} derecha />
        </div>
      )}
      {videoUrl && <BotonVideo href={videoUrl} label={jugado ? "Revive tu partido" : "Ver grabación"} />}
    </article>
  );
}

/** Goleadores y tarjetas de un equipo en un partido (bajo su nombre). */
function EventosEquipo({ eventos, equipoId, goles, derecha = false }: {
  eventos: EventosPartido; equipoId: string; goles: number; derecha?: boolean;
}) {
  const g = eventos.goles.filter((x) => x.equipoId === equipoId);
  const c = eventos.tarjetas.filter((x) => x.equipoId === equipoId);
  // Goles del marcador sin jugador (triunfo por default)
  const sinJugador = Math.max(0, goles - g.reduce((acc, x) => acc + x.n, 0));
  if (!g.length && !c.length && !sinJugador) return <div />;
  // Equipo de la derecha: ícono (balón/tarjeta) a la derecha del nombre
  const fila = `flex items-center gap-1.5 ${derecha ? "flex-row-reverse text-right" : ""}`;
  return (
    <ul className={`space-y-0.5 min-w-0 ${derecha ? "pr-11" : "pl-11"}`}>
      {g.map((x) => (
        <li key={`g${x.nombre}`} className={fila}>
          <Icono nombre="balon" className="text-ink-700" />
          <span className="truncate">{x.nombre}{x.n > 1 && <strong className="text-ink-800"> ×{x.n}</strong>}</span>
        </li>
      ))}
      {sinJugador > 0 && (
        <li className={`${fila} text-ink-400`}>
          <Icono nombre="balon" className="text-ink-700" />
          <span>×{sinJugador} por default</span>
        </li>
      )}
      {c.map((x, i) => (
        <li key={`c${i}`} className={fila}>
          <span className={`shrink-0 w-2 h-2.5 rounded-[2px] ${x.tipo === "roja" ? "bg-red-600" : "bg-amber-400"}`}
            aria-label={x.tipo === "roja" ? "Tarjeta roja" : "Tarjeta amarilla"} />
          <span className="truncate">{x.nombre}</span>
        </li>
      ))}
    </ul>
  );
}

/** Botón al video del partido con los colores e isotipo (play) de DE-SPORTS. */
export function BotonVideo({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="group mt-3 flex items-center justify-center gap-2.5 rounded-xl bg-azul-600 hover:bg-azul-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm shadow-azul-600/30 transition-colors"
    >
      <Image
        src="/brand/iso-verde.png"
        alt=""
        width={22}
        height={22}
        className="w-[22px] h-[22px] transition-transform group-hover:scale-110"
      />
      {label}
      <span className="font-semibold text-lima-500/90 text-xs">· solo en DE-SPORTS</span>
    </a>
  );
}

/** Foto del jugador en círculo; sin foto, sus iniciales con el color del equipo. */
export function JugadorFoto({ nombre, fotoUrl, color, size = 32 }: {
  nombre: string; fotoUrl: string | null; color?: string | null; size?: number;
}) {
  if (fotoUrl) {
    return (
      <Image src={fotoUrl} alt="" width={size} height={size} unoptimized
        className="rounded-full object-cover flex-shrink-0 bg-ink-100"
        style={{ width: size, height: size }} />
    );
  }
  const iniciales = nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
  return (
    <span aria-hidden
      className="rounded-full flex-shrink-0 inline-flex items-center justify-center font-bold text-white"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38), backgroundColor: color || "var(--lg-primario)" }}>
      {iniciales}
    </span>
  );
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1 mb-4">
      <h2 className="brand-title text-xl md:text-2xl text-ink-900 min-w-0">{children}</h2>
      {action}
    </div>
  );
}
