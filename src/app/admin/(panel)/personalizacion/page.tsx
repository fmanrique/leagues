import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { db, tables as t } from "@/db";
import { requireLigaAdmin } from "@/lib/authz";
import PersonalizacionClient from "./PersonalizacionClient";

export const metadata: Metadata = { title: "Personalización" };

export default async function PersonalizacionPage() {
  const { ligaId } = await requireLigaAdmin();
  const liga = await db.query.ligas.findFirst({ where: (l, { eq }) => eq(l.id, ligaId) });
  if (!liga) return null;
  const banners = await db.select({ id: t.ligaBanners.id, imagenUrl: t.ligaBanners.imagenUrl, enlace: t.ligaBanners.enlace })
    .from(t.ligaBanners).where(eq(t.ligaBanners.ligaId, ligaId))
    .orderBy(asc(t.ligaBanners.orden), asc(t.ligaBanners.createdAt));

  return (
    <PersonalizacionClient
      banners={banners}
      liga={{
        nombre: liga.nombre,
        slug: liga.slug,
        logoUrl: liga.logoUrl,
        colorPrimario: liga.colorPrimario,
        colorSecundario: liga.colorSecundario,
        colorAcento: liga.colorAcento,
        fondoRolUrl: liga.fondoRolUrl,
        fondoOgUrl: liga.fondoOgUrl,
        fondoCredencialUrl: liga.fondoCredencialUrl,
      }}
    />
  );
}
