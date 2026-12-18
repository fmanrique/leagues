import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, tables as t } from "@/db";
import { requirePanelUser } from "@/lib/authz";
import { cargarFichas } from "@/lib/fichas-data";
import FichaClient from "./FichaClient";

export const metadata: Metadata = { title: "Ficha Arbitral" };

export default async function FichaPage({ searchParams }: { searchParams: Promise<{ partido?: string }> }) {
  const { partido } = await searchParams;
  const { user, ligaId } = await requirePanelUser();
  if (user.rol === "admin_equipo") redirect("/admin");

  // Solo torneos en curso: los finalizados se consultan en Historial
  const torneoIds = (
    await db.select({ id: t.torneos.id }).from(t.torneos)
      .where(and(eq(t.torneos.ligaId, ligaId), eq(t.torneos.estado, "en_curso")))
  ).map((r) => r.id);

  const { partidos, jugadores } = await cargarFichas(
    torneoIds,
    user.rol === "arbitro" ? (user.arbitroId ?? null) : undefined,
  );
  return <FichaClient partidos={partidos} jugadores={jugadores} abrir={partido} />;
}
