"use client";
import { startTransition, useActionState, useEffect, useState } from "react";
import { Icono } from "@/components/Icono";
import { Field, FormError, Modal, inputCls } from "@/components/admin/ui";
import { etiquetaJornada } from "@/lib/eliminatoria";
import { hoyMexico, plural } from "@/lib/format";
import { agregarPartido, type AgregarState } from "./actions";
import type { EquipoTorneo, Opcion, PartidoRow } from "./CalendarioClient";

const AVISO = "col-span-2 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2";

/** Alta de un partido a mano, también con el torneo en curso. */
export default function AgregarPartidoModal({
  torneoId, partidos, equipos, canchas, arbitros, jornadaInicial, sinIniciar, onClose, onAgregado,
}: {
  torneoId: string; partidos: PartidoRow[]; equipos: EquipoTorneo[];
  canchas: Opcion[]; arbitros: Opcion[]; jornadaInicial: number; sinIniciar: boolean;
  onClose: () => void; onAgregado: (jornada: number) => void;
}) {
  const [state, enviar, guardando] = useActionState<AgregarState, FormData>(agregarPartido, {});
  useEffect(() => { if (state.jornada != null) onAgregado(state.jornada); }, [state, onAgregado]);

  // La fecha sigue a la jornada hasta que la liga la cambia
  const fechaDe = (j: number) => partidos.find((p) => p.jornada === j && !p.ronda)?.fecha ?? null;
  const [jornada, setJornada] = useState(String(jornadaInicial));
  const [fechaElegida, setFecha] = useState<string | null>(null);
  const fecha = fechaElegida ?? fechaDe(Number(jornada)) ?? fechaDe(jornadaInicial) ?? hoyMexico();
  const [localId, setLocal] = useState("");
  const [visitanteId, setVisitante] = useState("");

  const local = equipos.find((e) => e.id === localId);
  const conGrupos = equipos.some((e) => e.grupo);
  const rivales = equipos.filter((e) => e.id !== localId && (!local || e.grupo === local.grupo));
  const elegirLocal = (id: string) => {
    setLocal(id);
    const grupo = equipos.find((e) => e.id === id)?.grupo;
    if (id === visitanteId || equipos.find((e) => e.id === visitanteId)?.grupo !== grupo) setVisitante("");
  };

  const vigentes = partidos.filter((p) => p.estado !== "cancelado");
  const juega = (p: PartidoRow, id: string) => p.local.id === id || p.visitante.id === id;
  const elegidos = equipos.filter((e) => e.id === localId || e.id === visitanteId);
  const cruces = localId && visitanteId ? vigentes.filter((p) => juega(p, localId) && juega(p, visitanteId)) : [];
  const repiten = elegidos.filter((e) => vigentes.some((p) => p.jornada === Number(jornada) && juega(p, e.id)));
  const conHorarioFijo = elegidos.filter((e) => e.horarioFijo);

  const opcion = (e: EquipoTorneo) => (
    <option key={e.id} value={e.id}>{e.nombre}{conGrupos && e.grupo ? ` (Grupo ${e.grupo})` : ""}</option>
  );

  return (
    <Modal open onClose={onClose} title="Agregar partido">
      {/* Se envía a mano para que el formulario conserve lo capturado si hay aviso o error */}
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => enviar(fd));
      }}>
        <input type="hidden" name="torneoId" value={torneoId} />
        <input type="hidden" name="confirmado" value={state.aviso ?? ""} />
        <p className="text-sm text-ink-600">
          Es un partido extra: cuenta para la tabla, el goleo y las tarjetas aunque los equipos queden con
          distinto número de juegos.
          {sinIniciar && <> El torneo pasará a <strong>En curso</strong> y será visible en la página pública.</>}
        </p>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Local" htmlFor="ag-local">
            <select id="ag-local" name="equipoLocalId" required value={localId} onChange={(e) => elegirLocal(e.target.value)} className={inputCls}>
              <option value="">Elegir equipo…</option>
              {equipos.map(opcion)}
            </select>
          </Field>
          <Field label="Visitante" htmlFor="ag-visitante">
            <select id="ag-visitante" name="equipoVisitanteId" required value={visitanteId} onChange={(e) => setVisitante(e.target.value)} className={inputCls}>
              <option value="">Elegir equipo…</option>
              {rivales.map(opcion)}
            </select>
          </Field>
          {cruces.length > 0 && (
            <p className={AVISO}>
              <Icono nombre="alerta" className="mr-1" />Estos equipos ya tienen {plural(cruces.length, "cruce")} en el torneo
              {" "}({cruces.map(etiquetaJornada).join(", ")}). Puedes agregarlo de todas formas.
            </p>
          )}
          <Field label="Jornada" htmlFor="ag-jornada">
            <input id="ag-jornada" name="jornada" type="number" min={1} max={999} required value={jornada}
              onChange={(e) => setJornada(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Fecha" htmlFor="ag-fecha">
            <input id="ag-fecha" name="fecha" type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} className={inputCls} />
          </Field>
          {repiten.length > 0 && (
            <p className={AVISO}>
              <Icono nombre="alerta" className="mr-1" />{repiten.map((e) => e.nombre).join(" y ")} ya
              {repiten.length > 1 ? " tienen" : " tiene"} partido en la J{jornada}. Puedes agregarlo de todas formas.
            </p>
          )}
          <Field label="Hora" htmlFor="ag-hora">
            <input id="ag-hora" name="hora" type="time" required className={inputCls} />
          </Field>
          <Field label="Cancha" htmlFor="ag-cancha">
            <select id="ag-cancha" name="canchaId" className={inputCls}>
              <option value="">Por definir</option>
              {canchas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </Field>
          {conHorarioFijo.length > 0 && (
            <p className={AVISO}>
              <Icono nombre="alerta" className="mr-1" />
              {conHorarioFijo.map((e) => `${e.nombre} tiene horario fijo pagado a las ${e.horarioFijo}`).join("; ")}.
            </p>
          )}
          <Field label="Árbitro" htmlFor="ag-arbitro" className="col-span-2">
            <select id="ag-arbitro" name="arbitroId" className={inputCls}>
              <option value="">Por definir</option>
              {arbitros.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
            </select>
          </Field>
        </div>
        {state.aviso && (
          <p role="alert" className="text-sm font-semibold text-amber-800 bg-amber-50 border border-amber-300 rounded-xl px-3.5 py-2.5">
            <Icono nombre="alerta" className="mr-1" />{state.aviso} Cambia los datos o agrégalo de todas formas.
          </p>
        )}
        <FormError error={state.error} />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-ink-200 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50">
            Cancelar
          </button>
          <button type="submit" disabled={guardando}
            className="inline-flex items-center justify-center whitespace-nowrap rounded-xl bg-azul-600 hover:bg-azul-700 disabled:opacity-60 px-4 py-2.5 text-sm font-bold text-white transition">
            {guardando ? "Agregando…" : state.aviso ? "Agregar de todas formas" : "Agregar partido"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
