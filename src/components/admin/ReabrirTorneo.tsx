"use client";
import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal, SubmitButton, FormError } from "./ui";
import { reabrirTorneo } from "@/app/admin/(panel)/torneos/actions";

/** Botón con confirmación para regresar un torneo finalizado a "En curso". */
export default function ReabrirTorneo({ id, nombre, compacto = false, despues, className }: {
  id: string; nombre: string; compacto?: boolean;
  /** Reemplaza el estilo del botón */
  className?: string;
  /** A dónde ir al reabrir (p. ej. desde Historial, donde el torneo deja de estar) */
  despues?: string;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [state, action] = useActionState<{ error?: string; ok?: boolean }, FormData>(async (prev, fd) => {
    const r = await reabrirTorneo(prev, fd);
    if (r.ok) {
      setAbierto(false);
      if (despues) router.push(despues);
    }
    return r;
  }, {});
  return (
    <>
      <button onClick={() => setAbierto(true)}
        className={className ?? (compacto
          ? "text-xs font-semibold text-azul-600 hover:text-azul-800 whitespace-nowrap"
          : "rounded-xl border-2 border-azul-600 px-4 py-2 text-sm font-bold text-azul-600 hover:bg-azul-600 hover:text-white transition whitespace-nowrap")}>
        Reabrir torneo
      </button>
      <Modal open={abierto} onClose={() => setAbierto(false)} title={`Reabrir ${nombre}`}>
        <div className="space-y-3 text-sm text-ink-700">
          <p>El torneo regresa a <strong>En curso</strong>:</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Vuelve a aparecer en Ficha Arbitral y sus fichas se pueden corregir.</li>
            <li>Sale de Historial mientras esté abierto.</li>
            <li>Al terminar las correcciones, vuelve a marcarlo como finalizado.</li>
          </ul>
        </div>
        <FormError error={state.error} />
        <div className="flex justify-end gap-2 mt-5">
          <button onClick={() => setAbierto(false)}
            className="rounded-xl border border-ink-200 px-4 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50">
            Cancelar
          </button>
          <form action={action}>
            <input type="hidden" name="id" value={id} />
            <SubmitButton pendingLabel="Reabriendo…">Sí, reabrir torneo</SubmitButton>
          </form>
        </div>
      </Modal>
    </>
  );
}
