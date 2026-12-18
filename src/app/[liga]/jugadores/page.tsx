import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLigaPublica, getJugadoresPublicos } from "@/lib/public-data";
import { SectionTitle } from "@/components/public/shared";
import BuscadorJugadores from "./BuscadorJugadores";

export const revalidate = 60;

export const metadata: Metadata = { title: "Jugadores" };

/** Buscador público de jugadores de la liga: nombre, número o equipo. */
export default async function JugadoresPage({ params }: { params: Promise<{ liga: string }> }) {
  const { liga: slug } = await params;
  const liga = await getLigaPublica(slug);
  if (!liga) notFound();
  const jugadores = await getJugadoresPublicos(liga.id);

  return (
    <div>
      <SectionTitle>Jugadores</SectionTitle>
      <BuscadorJugadores slug={slug} jugadores={jugadores} />
    </div>
  );
}
