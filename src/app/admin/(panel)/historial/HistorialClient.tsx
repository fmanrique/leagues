"use client";
import { Icono } from "@/components/Icono";
import Link from "next/link";
import { useMemo, useState } from "react";
import { EmptyState, TeamBadge, inputCls } from "@/components/admin/ui";
import { fmtFechaCorta } from "@/lib/format";
import { RAMA } from "@/lib/labels";

export interface TorneoHistorico {
  id: string; nombre: string; rama: string; categoria: string;
  inicio: string; fin: string | null; partidos: number; equipos: number;
  campeon: { nombre: string; color: string; logoUrl: string | null; pts: number } | null;
  goleador: { nombre: string; equipo: string; goles: number } | null;
}

const anio = (tr: TorneoHistorico) => (tr.fin ?? tr.inicio).slice(0, 4);

export default function HistorialClient({ torneos }: { torneos: TorneoHistorico[] }) {
  const [q, setQ] = useState("");
  const [anioF, setAnioF] = useState("");
  const [ramaF, setRamaF] = useState("");
  const anios = useMemo(() => [...new Set(torneos.map(anio))].sort().reverse(), [torneos]);
  const ramas = useMemo(() => [...new Set(torneos.map((x) => x.rama))], [torneos]);
  const visibles = torneos.filter((tr) =>
    (!q || tr.nombre.toLowerCase().includes(q.trim().toLowerCase()))
    && (!anioF || anio(tr) === anioF)
    && (!ramaF || tr.rama === ramaF)
  );

  if (torneos.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-ink-200 shadow-sm">
        <EmptyState icon="torneos" text="Aún no hay torneos finalizados. Cuando un torneo termine y se marque como finalizado, aparecerá aquí." />
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-5">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar torneo…"
          aria-label="Buscar torneo" className={`${inputCls} flex-1 min-w-48 sm:flex-none sm:w-64 bg-white`} />
        <select value={anioF} onChange={(e) => setAnioF(e.target.value)} aria-label="Año"
          className={`${inputCls} flex-1 min-w-32 sm:flex-none sm:w-36 bg-white`}>
          <option value="">Todos los años</option>
          {anios.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        {ramas.length > 1 && (
          <select value={ramaF} onChange={(e) => setRamaF(e.target.value)} aria-label="Rama"
            className={`${inputCls} flex-1 min-w-32 sm:flex-none sm:w-40 bg-white`}>
            <option value="">Todas las ramas</option>
            {ramas.map((r) => <option key={r} value={r}>{RAMA[r] ?? r}</option>)}
          </select>
        )}
        <span className="self-center text-sm text-ink-500 ml-auto">
          {visibles.length} de {torneos.length} torneo{torneos.length === 1 ? "" : "s"}
        </span>
      </div>

      {visibles.length === 0 ? (
        <div className="bg-white rounded-xl border border-ink-200 shadow-sm">
          <EmptyState icon="torneos" text="Ningún torneo coincide con la búsqueda" />
        </div>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibles.map((tr) => (
            <Link key={tr.id} href={`/admin/historial/${tr.id}`}
              className="group bg-white rounded-xl border border-ink-200 shadow-sm hover:border-azul-600 hover:shadow-md transition p-5 flex flex-col">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="brand-title text-lg text-ink-900 truncate group-hover:text-azul-600">{tr.nombre}</h3>
                  <p className="text-xs text-ink-500 mt-0.5">
                    {fmtFechaCorta(tr.inicio)} – {tr.fin ? fmtFechaCorta(tr.fin) : "—"} {anio(tr)}
                  </p>
                </div>
                <span className="text-[11px] font-semibold rounded-full bg-ink-100 text-ink-600 px-2 py-0.5 shrink-0">
                  {RAMA[tr.rama] ?? tr.rama}{tr.categoria ? ` · ${tr.categoria}` : ""}
                </span>
              </div>

              <div className="mt-4 space-y-2.5 flex-1">
                <div className="flex items-center gap-2.5">
                  <Icono nombre="trofeo" className="text-xl text-amber-500" />
                  {tr.campeon ? (
                    <>
                      <TeamBadge nombre={tr.campeon.nombre} color={tr.campeon.color} logoUrl={tr.campeon.logoUrl} size={26} />
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-ink-900 truncate">{tr.campeon.nombre}</span>
                        <span className="block text-xs text-ink-500">Campeón · {tr.campeon.pts} pts</span>
                      </span>
                    </>
                  ) : <span className="text-sm text-ink-400">Sin resultados</span>}
                </div>
                <div className="flex items-center gap-2.5">
                  <Icono nombre="balon" className="text-xl text-ink-700" />
                  {tr.goleador ? (
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-ink-900 truncate">{tr.goleador.nombre}</span>
                      <span className="block text-xs text-ink-500 truncate">Campeón goleador · {tr.goleador.goles} goles · {tr.goleador.equipo}</span>
                    </span>
                  ) : <span className="text-sm text-ink-400">Sin goles registrados</span>}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-ink-100 flex items-center justify-between text-xs text-ink-500">
                <span>{tr.equipos} equipos · {tr.partidos} partidos</span>
                <span className="font-bold text-azul-600">Ver torneo <Icono nombre="flecha-der" /></span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
