import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireLigaAdmin } from "@/lib/authz";
import { PageHeader } from "@/components/admin/ui";
import { Icono } from "@/components/Icono";
import { filasTorneos, opcionesFormTorneo } from "../../datos";
import TorneoForm from "../../TorneoForm";

export const metadata: Metadata = { title: "Editar torneo" };

export default async function EditarTorneoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { user, ligaId } = await requireLigaAdmin();
  const [[torneo], opciones] = await Promise.all([filasTorneos(ligaId, id), opcionesFormTorneo(ligaId)]);
  if (!torneo) notFound();
  // Finalizados y cancelados son historial: se reabren desde la lista
  if (["finalizado", "cancelado"].includes(torneo.estado) && user.rol !== "superadmin") redirect("/admin/torneos");
  return (
    <div>
      <Link href="/admin/torneos" className="text-sm font-semibold text-azul-600 hover:text-azul-800">
        <Icono nombre="flecha-izq" /> Torneos
      </Link>
      <PageHeader title={`Editar · ${torneo.nombre}`} subtitle="Los cambios se guardan al presionar Guardar cambios" />
      <TorneoForm torneo={torneo} {...opciones} />
    </div>
  );
}
