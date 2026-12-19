import Link from "next/link";
import { Icono } from "@/components/Icono";
import { TeamMark } from "@/components/public/shared";
import { fmtFechaCorta } from "@/lib/format";
import { claveLugar, columnas, llaveJugada, nombreCorto, nombreRonda, opcionesCruce, porDefinir, type Llave } from "@/lib/eliminatoria";

const PRIMARIO = "var(--lg-primario, var(--color-azul-600))";

/**
 * Cuadro de la eliminatoria: llaves conectadas en pantallas grandes y por
 * ronda en celular. En el sitio enlaza a los equipos (slug); en el panel la
 * liga puede programar cada llave (onProgramar) o cambiar los cruces
 * (onIntercambiar: cada lugar se vuelve un selector).
 */
export default function CuadroEliminatoria({ llaves, slug, torneoId, onProgramar, onIntercambiar }: {
  llaves: Llave[]; slug?: string; torneoId?: string; onProgramar?: (l: Llave) => void;
  /** Recibe las claves (claveLugar) de los dos lugares que se intercambian */
  onIntercambiar?: (a: string, b: string) => void;
}) {
  const cols = columnas(llaves);
  const opciones = new Map(onIntercambiar ? cols.map((c) => [c.ronda as string, opcionesCruce(llaves, c.ronda)]) : []);
  const tercero = llaves.find((l) => l.ronda === "tercer_lugar");
  const tarjeta = (l: Llave) => (
    <TarjetaLlave key={l.id} l={l} slug={slug} torneoId={torneoId} onProgramar={onProgramar}
      opciones={llaveJugada(l) ? undefined : opciones.get(l.ronda)} onIntercambiar={onIntercambiar} />
  );

  return (
    <>
      {/* Pantalla grande: cuadro completo */}
      <div className="hidden md:block overflow-x-auto pb-2">
        <div className="min-w-max">
          <div className="flex">
            {cols.map((c, i) => (
              <div key={c.ronda} className={`flex-1 min-w-[210px] ${i ? "ml-8" : ""}`}>
                <h3 className="text-center text-xs font-bold uppercase tracking-wider text-ink-500 mb-3">{c.label}</h3>
              </div>
            ))}
          </div>
          <div className="flex items-stretch">
            {cols.map((c, i) => (
              <div key={c.ronda} className="flex-1 min-w-[210px] flex items-stretch">
                {i > 0 && <Conectores previos={cols[i - 1].lugares} n={c.llaves} />}
                <div className="flex-1 min-w-[210px] flex flex-col">
                  {c.lugares.map((l, k) => (
                    <div key={k} className="flex-1 flex items-center py-1.5"><div className="w-full">{l && tarjeta(l)}</div></div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {tercero && (
            <div className="flex justify-end mt-5">
              <div className="w-[260px]">
                <h3 className="text-center text-xs font-bold uppercase tracking-wider text-ink-500 mb-2">Tercer lugar</h3>
                {tarjeta(tercero)}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Celular: una ronda debajo de otra */}
      <div className="md:hidden space-y-6">
        {cols.flatMap((c) => [
          ...(c.ronda === "final" && tercero ? [{ ronda: "tercer_lugar", lista: [tercero] }] : []),
          { ronda: c.ronda as string, lista: c.lugares.filter((l): l is Llave => l != null) },
        ]).map(({ ronda, lista }) => (
          <section key={ronda}>
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-500 mb-2">{nombreRonda(ronda)}</h3>
            <div className="space-y-2.5">{lista.map(tarjeta)}</div>
          </section>
        ))}
      </div>
    </>
  );
}

/** Líneas que unen cada par de llaves con la siguiente ronda. */
function Conectores({ previos, n }: { previos: (Llave | null)[]; n: number }) {
  return (
    <div className="w-8 shrink-0 flex flex-col" aria-hidden>
      {Array.from({ length: n }, (_, i) => {
        const arriba = previos[i * 2], abajo = previos[i * 2 + 1];
        return (
          <div key={i} className="flex-1 flex flex-col relative">
            <div className="flex-1" />
            <div className={`flex-1 mr-4 ${arriba ? "border-t-2 border-r-2 border-ink-300 rounded-tr-lg" : ""}`} />
            <div className={`flex-1 mr-4 ${abajo ? "border-b-2 border-r-2 border-ink-300 rounded-br-lg" : ""}`} />
            <div className="flex-1" />
            {(arriba || abajo) && <span className="absolute right-0 top-1/2 -mt-px w-4 border-t-2 border-ink-300" />}
          </div>
        );
      })}
    </div>
  );
}

function TarjetaLlave({ l, slug, torneoId, onProgramar, opciones, onIntercambiar }: {
  l: Llave; slug?: string; torneoId?: string; onProgramar?: (l: Llave) => void;
  opciones?: ReturnType<typeof opcionesCruce>; onIntercambiar?: (a: string, b: string) => void;
}) {
  const jugado = l.golesLocal != null && l.golesVisitante != null;
  const penales = l.penalesLocal != null && l.penalesVisitante != null;
  const fila = (lado: "local" | "visitante") => {
    const e = l[lado];
    const gano = l.ganador === lado;
    const goles = lado === "local" ? l.golesLocal : l.golesVisitante;
    const pen = lado === "local" ? l.penalesLocal : l.penalesVisitante;
    if (opciones?.length && onIntercambiar) {
      const clave = claveLugar({ ronda: l.ronda, orden: l.orden, lado });
      const directos = opciones.filter((o) => o.directo);
      return (
        <div className="px-2 py-1.5">
          <select value={clave} onChange={(ev) => onIntercambiar(clave, ev.target.value)}
            aria-label={`${nombreCorto(l.ronda)} ${l.orden + 1}, ${lado === "local" ? "primer" : "segundo"} equipo`}
            className={`h-10 w-full rounded-lg border border-azul-400 bg-white px-2 text-sm outline-none focus:border-azul-600 focus:ring-2 focus:ring-azul-600/25 ${e ? "font-semibold text-ink-900" : "text-ink-600"}`}>
            {opciones.filter((o) => !o.directo).map((o) => <option key={o.clave} value={o.clave}>{o.texto}</option>)}
            {directos.length > 0 && (
              <optgroup label="Pasan directo a la siguiente ronda">
                {directos.map((o) => <option key={o.clave} value={o.clave}>{o.texto}</option>)}
              </optgroup>
            )}
          </select>
        </div>
      );
    }
    const nombre = `text-sm leading-tight line-clamp-2 break-words ${gano ? "font-bold text-ink-900" : l.ganador ? "text-ink-400" : "font-semibold text-ink-800"}`;
    return (
      <div className="flex items-center gap-2 px-3 py-2 min-h-11">
        {e ? <TeamMark equipo={{ id: e.id, nombre: e.nombre, colorLocal: e.color, logoUrl: e.logoUrl }} size={24} />
          : <span className="w-6 h-6 shrink-0 rounded-full border-2 border-dashed border-ink-200" />}
        <span className="min-w-0 flex-1">
          {!e ? <span className="block text-xs text-ink-400">{porDefinir(l.ronda, l.orden, lado)}</span>
            : slug ? <Link href={`/${slug}/equipos/${e.id}${torneoId ? `?torneo=${torneoId}` : ""}`} className={`${nombre} hover:underline`}>{e.nombre}</Link>
            : <span className={nombre}>{e.nombre}</span>}
        </span>
        {e?.origen && <span className="text-[10px] font-bold text-ink-400">{e.origen}</span>}
        {jugado && (
          <span className={`brand-title text-lg leading-none whitespace-nowrap ${gano ? "" : "text-ink-400"}`} style={gano ? { color: PRIMARIO } : undefined}>
            {goles}{penales && <span className="text-xs"> ({pen})</span>}
          </span>
        )}
      </div>
    );
  };
  return (
    <article className="bg-white rounded-xl border border-ink-200 shadow-sm overflow-hidden"
      style={l.ronda === "final" ? { borderColor: PRIMARIO, borderWidth: 2 } : undefined}>
      <div className="divide-y divide-ink-100">{fila("local")}{fila("visitante")}</div>
      <div className={`flex items-center justify-between gap-2 bg-ink-50 px-3 py-1.5 text-[11px] text-ink-500 ${!l.fecha && l.ronda === "tercer_lugar" ? "hidden" : ""}`}>
        <span className="min-w-0">
          {(!l.fecha || onIntercambiar) && l.ronda !== "tercer_lugar" && <strong>{nombreCorto(l.ronda)}{l.ronda === "final" ? "" : ` ${l.orden + 1}`}</strong>}
          {l.fecha && <>{onIntercambiar && l.ronda !== "tercer_lugar" && " · "}{fmtFechaCorta(l.fecha)} · {l.hora}{l.cancha ? ` · ${l.cancha}` : ""}</>}{penales && <strong> · Penales</strong>}
        </span>
        {onProgramar && !jugado && (
          <button type="button" onClick={() => onProgramar(l)} aria-label="Cambiar horario" className="shrink-0 font-bold text-azul-600 hover:text-azul-800 py-1">
            <Icono nombre="lapiz" /> Horario
          </button>
        )}
      </div>
    </article>
  );
}
