import type { Metadata } from "next";
import Link from "next/link";
import { requireLigaAdmin } from "@/lib/authz";
import { PageHeader } from "@/components/admin/ui";
import { Icono } from "@/components/Icono";
import { opcionesFormTorneo } from "../datos";
import TorneoForm from "../TorneoForm";

export const metadata: Metadata = { title: "Nuevo torneo" };

export default async function NuevoTorneoPage() {
  const { ligaId } = await requireLigaAdmin();
  const opciones = await opcionesFormTorneo(ligaId);
  return (
    <div>
      <Link href="/admin/torneos" className="text-sm font-semibold text-azul-600 hover:text-azul-800">
        <Icono nombre="flecha-izq" /> Torneos
      </Link>
      <PageHeader title="Nuevo torneo" subtitle="Configura el torneo; al terminar genera su calendario desde la lista de torneos" />
      <TorneoForm torneo={null} {...opciones} />
    </div>
  );
}
