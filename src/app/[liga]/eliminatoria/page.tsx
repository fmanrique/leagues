import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLigaPublica, getTorneoDefault } from "@/lib/public-data";
import { cargarLlaves } from "@/lib/eliminatoria-data";
import { podio, type EquipoLlave } from "@/lib/eliminatoria";
import { SectionTitle, TeamMark } from "@/components/public/shared";
import CuadroEliminatoria from "@/components/CuadroEliminatoria";
import ImagenCarrusel from "@/components/public/CompartirImagenes";
import { Icono } from "@/components/Icono";
import { versionImagenes } from "@/lib/imagenes-version";

export const metadata: Metadata = { title: "Eliminatoria" };

export default async function EliminatoriaPublica({ params, searchParams }: {
  params: Promise<{ liga: string }>;
  searchParams: Promise<{ torneo?: string }>;
}) {
  const [{ liga: slug }, { torneo: torneoParam }] = await Promise.all([params, searchParams]);
  const liga = await getLigaPublica(slug);
  if (!liga) notFound();
  const torneo = await getTorneoDefault(liga.id, torneoParam);
  const llaves = torneo ? await cargarLlaves(torneo.id) : [];
  if (!torneo || !llaves.length) {
    return <p className="text-center py-20 text-ink-500">Este torneo aún no tiene eliminatoria.</p>;
  }
  const { campeon, subcampeon, tercero } = podio(llaves);
  const v = await versionImagenes(liga.id, torneo.id);
  const lugar = (e: EquipoLlave, texto: string) => (
    <span className="flex items-center gap-2 text-sm text-white/85">
      <TeamMark equipo={{ id: e.id, nombre: e.nombre, colorLocal: e.color, logoUrl: e.logoUrl }} size={28} />
      <span>{texto}<strong className="block text-white">{e.nombre}</strong></span>
    </span>
  );

  return (
    <div>
      <SectionTitle>Eliminatoria</SectionTitle>
      <p className="text-sm text-ink-500 -mt-2 mb-5">{torneo.nombre} · partido único, los empates se definen en penales</p>

      {campeon && (
        <section className="rounded-2xl p-5 md:p-6 mb-7 flex flex-wrap items-center gap-x-8 gap-y-4" style={{ backgroundColor: "var(--lg-secundario)" }}>
          <div className="flex items-center gap-4">
            <TeamMark equipo={{ id: campeon.id, nombre: campeon.nombre, colorLocal: campeon.color, logoUrl: campeon.logoUrl }} size={64} />
            <div>
              <p className="text-xs font-bold uppercase tracking-widest" style={{ color: "var(--lg-acento)" }}><Icono nombre="trofeo" /> Campeón</p>
              <p className="brand-title text-2xl md:text-3xl text-white">{campeon.nombre}</p>
            </div>
          </div>
          {subcampeon && lugar(subcampeon, "Subcampeón")}
          {tercero && lugar(tercero, "Tercer lugar")}
        </section>
      )}

      <CuadroEliminatoria llaves={llaves} slug={slug} torneoId={torneo.id} />

      <div className="mt-10">
        <SectionTitle>Compartir la eliminatoria</SectionTitle>
        <ImagenCarrusel
          paginas={[`/api/llave/${slug}/${torneo.id}?v=${v}`]}
          alt="Cuadro de la eliminatoria"
          archivoBase={`eliminatoria-${slug}`}
          titulo={`Eliminatoria · ${torneo.nombre} · ${liga.nombre}`}
          cajaTitulo="Descargar y compartir"
          descripcion="La imagen se genera con el branding de la liga y se actualiza sola conforme avanzan los equipos."
        />
      </div>
    </div>
  );
}
