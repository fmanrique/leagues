import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getLigaPublica, getTorneosPublicos, getTorneoDefault } from "@/lib/public-data";
import { computeStandings, paginasTabla } from "@/lib/stats";
import { esDirecta } from "@/lib/eliminatoria";
import { SectionTitle } from "@/components/public/shared";
import ImagenCarrusel from "@/components/public/CompartirImagenes";
import { versionImagenes } from "@/lib/imagenes-version";
import TablaPosiciones from "./TablaPosiciones";

export async function generateMetadata({ params, searchParams }: {
  params: Promise<{ liga: string }>;
  searchParams: Promise<{ torneo?: string }>;
}): Promise<Metadata> {
  const [{ liga: slug }, { torneo: torneoParam }] = await Promise.all([params, searchParams]);
  const base: Metadata = { title: "Tabla de posiciones" };
  const liga = await getLigaPublica(slug);
  if (!liga) return base;
  const torneo = await getTorneoDefault(liga.id, torneoParam);
  if (!torneo || esDirecta(torneo)) return base;
  const tabla = await computeStandings(torneo.id);
  if (!tabla.length || !tabla.some((r) => r.pj > 0)) return base;

  const titulo = `Tabla de posiciones · ${torneo.nombre}`;
  return {
    ...base,
    openGraph: {
      title: `${titulo} · ${liga.nombre}`,
      description: tabla.some((r) => r.grupo)
        ? `Fase de grupos: posiciones de los ${tabla.length} equipos del torneo.`
        : tabla.length > 10
        ? `Top 10 de ${tabla.length} equipos del torneo.`
        : `Posiciones de los ${tabla.length} equipos del torneo.`,
      // Vista previa del link: top 10 de la tabla en 1200×630 (JPEG)
      images: [{
        url: `/api/tabla-og/${slug}/${torneo.id}/imagen.jpg`,
        width: 1200,
        height: 630,
        alt: titulo,
      }],
    },
  };
}

export default async function TablaPage({ params, searchParams }: {
  params: Promise<{ liga: string }>;
  searchParams: Promise<{ torneo?: string }>;
}) {
  const [{ liga: slug }, { torneo: torneoParam }] = await Promise.all([params, searchParams]);
  const liga = await getLigaPublica(slug);
  if (!liga) notFound();

  const [torneos, torneo] = await Promise.all([
    getTorneosPublicos(liga.id),
    getTorneoDefault(liga.id, torneoParam),
  ]);

  if (!torneo) {
    return (
      <p className="text-center py-20 text-ink-500">
        Esta liga aún no tiene torneos publicados.
      </p>
    );
  }

  // Eliminación directa: no hay tabla, se ve su llave
  if (esDirecta(torneo)) redirect(`/${slug}/eliminatoria?torneo=${torneo.id}`);

  const tabla = await computeStandings(torneo.id);

  // Imagen compartible: máx. 10 posiciones por imagen (paginada como el rol);
  // con grupos, una imagen (o más) por grupo
  const totalPaginas = Math.max(1, paginasTabla(tabla).length);
  // ?v= cambia solo cuando cambian los datos: la imagen se queda en el CDN
  const v = await versionImagenes(liga.id, torneo.id);
  const imgUrls = Array.from({ length: totalPaginas }, (_, i) =>
    `/api/tabla/${slug}/${torneo.id}?${totalPaginas > 1 ? `p=${i + 1}&` : ""}v=${v}`
  );
  const hayJugados = tabla.some((r) => r.pj > 0);

  return (
    <div>
      <SectionTitle
      >
        Tabla de posiciones
      </SectionTitle>
      <p className="text-sm text-ink-500 -mt-2 mb-5">{torneo.nombre}</p>

      <TablaPosiciones filas={tabla} slug={slug} torneoId={torneo.id} />

      {tabla.length > 0 && hayJugados && (
        <div className="mt-10">
          <SectionTitle>Compartir la tabla</SectionTitle>
          <ImagenCarrusel
            paginas={imgUrls}
            alt="Tabla de posiciones"
            archivoBase={`tabla-${slug}`}
            titulo={`Tabla de posiciones · ${torneo.nombre} · ${liga.nombre}`}
            cajaTitulo="Descargar y compartir"
            descripcion="La imagen se genera con el branding de la liga y se actualiza sola con cada resultado capturado."
            notaPreview={tabla.some((r) => r.grupo)
              ? "El link compartido muestra una vista previa con los primeros de cada grupo."
              : "El link compartido muestra una vista previa con el top 10 de la tabla."}
          />
        </div>
      )}
    </div>
  );
}
