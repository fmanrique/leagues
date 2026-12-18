"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Modal, SubmitButton, FormError } from "./ui";
import { Icono } from "@/components/Icono";
import { finalizarTorneo } from "@/app/admin/(panel)/torneos/actions";

/**
 * Botón con confirmación para marcar un torneo como finalizado.
 * `pendientes`: fichas sin capturar; si hay, la ventana explica cómo
 * resolverlas y no deja confirmar (el servidor lo valida igual).
 * `compacto`: estilo de enlace para la tarjeta del torneo.
 */
export default function FinalizarTorneo({ id, nombre, pendientes = 0, sinEliminatoria = false, compacto = false, className }: {
  id: string; nombre: string; pendientes?: number; compacto?: boolean;
  /** Torneo con grupos que no ha armado su eliminatoria: se avisa antes de cerrar */
  sinEliminatoria?: boolean;
  /** Reemplaza el estilo del botón (la versión compacta) */
  className?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [state, action] = useActionState<{ error?: string; ok?: boolean }, FormData>(async (prev, fd) => {
    const r = await finalizarTorneo(prev, fd);
    if (r.ok) setAbierto(false);
    return r;
  }, {});
  return (
    <>
      {compacto ? (
        <button onClick={() => setAbierto(true)}
          className={className ?? "inline-flex items-center gap-1 text-xs font-semibold text-azul-600 hover:text-azul-800 whitespace-nowrap"}>
          <Icono nombre="bandera" /> Finalizar
        </button>
      ) : (
        <button onClick={() => setAbierto(true)}
          className="text-xs font-bold text-white bg-azul-600 hover:bg-azul-800 rounded-lg px-3 py-1.5 whitespace-nowrap">
          Marcar como finalizado
        </button>
      )}
      <Modal open={abierto} onClose={() => setAbierto(false)} title={`Finalizar ${nombre}`}>
        {pendientes > 0 ? (
          <div className="space-y-3 text-sm text-ink-700">
            <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              <Icono nombre="alerta" className="mr-1" />
              Aún {pendientes === 1 ? "falta 1 ficha" : `faltan ${pendientes} fichas`} por capturar.
            </p>
            <p>
              Para finalizar el torneo, todos sus partidos deben tener ficha. Captúralas en{" "}
              <Link href="/admin/ficha" className="font-semibold text-azul-600 hover:text-azul-800">Ficha Arbitral</Link>
              {" "}o, si algún partido ya no se va a jugar, márcalo como <strong>Cancelado</strong> en{" "}
              <Link href="/admin/calendario" className="font-semibold text-azul-600 hover:text-azul-800">Calendario</Link>.
            </p>
          </div>
        ) : (
          <div className="space-y-3 text-sm text-ink-700">
            <p>Todas las fichas de <strong>{nombre}</strong> están capturadas.</p>
            {sinEliminatoria && (
              <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                <Icono nombre="alerta" className="mr-1" />
                Este torneo tiene grupos y aún no tiene eliminatoria. Si falta jugarla, ármala primero en{" "}
                <Link href={`/admin/torneos/${id}/eliminatoria`} className="font-semibold text-azul-600 hover:text-azul-800">Eliminatoria</Link>.
              </p>
            )}
            <ul className="list-disc pl-5 space-y-1">
              <li>Dejará de aparecer en Ficha Arbitral y pasará a <strong>Historial</strong>, con su tabla final, goleo y resultados.</li>
              <li>Sus fichas quedarán en solo lectura.</li>
              <li>Se guarda la plantilla de cada equipo: si lo reabres después, sus fichas usan esos jugadores aunque hoy estén en otro equipo o dados de baja.</li>
              <li>Si después necesitas corregir algo, puedes reabrirlo desde Historial o Torneos.</li>
            </ul>
          </div>
        )}
        <FormError error={state.error} />
        <div className="flex justify-end gap-2 mt-5">
          <button onClick={() => setAbierto(false)}
            className="rounded-xl border border-ink-200 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50">
            {pendientes > 0 ? "Cerrar" : "Cancelar"}
          </button>
          {pendientes === 0 && (
            <form action={action}>
              <input type="hidden" name="id" value={id} />
              <SubmitButton pendingLabel="Finalizando…">Sí, finalizar torneo</SubmitButton>
            </form>
          )}
        </div>
      </Modal>
    </>
  );
}
