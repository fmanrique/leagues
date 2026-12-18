import type { Metadata } from "next";
import { db } from "@/db";
import { requirePanelUser } from "@/lib/authz";
import { filasTorneos } from "./datos";
import TorneosClient from "./TorneosClient";

export const metadata: Metadata = { title: "Torneos" };

export default async function TorneosPage() {
  const { user, ligaId } = await requirePanelUser();
  const [torneos, equipos] = await Promise.all([
    filasTorneos(ligaId),
    db.query.equipos.findMany({
      where: (e, { and, eq }) => and(eq(e.ligaId, ligaId), eq(e.activo, true)),
      orderBy: (e, { asc }) => asc(e.nombre),
      columns: { id: true, nombre: true, colorLocal: true, horarioFijo: true, horarioFijoMonto: true },
    }),
  ]);
  const canEdit = user.rol === "superadmin" || user.rol === "admin_liga";
  return <TorneosClient torneos={torneos} equipos={equipos} canEdit={canEdit} esSuper={user.rol === "superadmin"} />;
}
