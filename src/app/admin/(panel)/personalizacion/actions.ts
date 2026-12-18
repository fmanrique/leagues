"use server";
import { revalidatePath } from "next/cache";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, tables as t } from "@/db";
import { requireLigaAdmin } from "@/lib/authz";
import { saveImage, deleteImage, UploadError } from "@/lib/storage";
import { MAX_BANNERS } from "@/lib/banners";

export type ActionState = { error?: string; ok?: boolean };

const coloresSchema = z.object({
  colorPrimario: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color primario inválido"),
  colorSecundario: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color secundario inválido"),
  colorAcento: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color de acento inválido"),
});

export async function updateBranding(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId } = await requireLigaAdmin();

  const parsed = coloresSchema.safeParse({
    colorPrimario: formData.get("colorPrimario"),
    colorSecundario: formData.get("colorSecundario"),
    colorAcento: formData.get("colorAcento"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const actual = await db.query.ligas.findFirst({
    where: (l, { eq }) => eq(l.id, ligaId),
    columns: { logoUrl: true, fondoRolUrl: true, fondoOgUrl: true, fondoCredencialUrl: true },
  });

  const patch: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
  // Imágenes sustituidas: se borran del storage después de guardar la nueva URL
  const reemplazadas: (string | null)[] = [];

  try {
    const logo = formData.get("logo");
    if (logo instanceof File && logo.size > 0) {
      patch.logoUrl = await saveImage(logo, `ligas/${ligaId}/logo`);
      reemplazadas.push(actual?.logoUrl ?? null);
    }
    const fondo = formData.get("fondoRol");
    if (fondo instanceof File && fondo.size > 0) {
      patch.fondoRolUrl = await saveImage(fondo, `ligas/${ligaId}/fondo-rol`);
      reemplazadas.push(actual?.fondoRolUrl ?? null);
    }
    const fondoOg = formData.get("fondoOg");
    if (fondoOg instanceof File && fondoOg.size > 0) {
      patch.fondoOgUrl = await saveImage(fondoOg, `ligas/${ligaId}/fondo-og`);
      reemplazadas.push(actual?.fondoOgUrl ?? null);
    }
    const fondoCred = formData.get("fondoCredencial");
    if (fondoCred instanceof File && fondoCred.size > 0) {
      patch.fondoCredencialUrl = await saveImage(fondoCred, `ligas/${ligaId}/fondo-credencial`);
      reemplazadas.push(actual?.fondoCredencialUrl ?? null);
    }
  } catch (e) {
    if (e instanceof UploadError) return { error: e.message };
    throw e;
  }

  await db.update(t.ligas).set(patch).where(eq(t.ligas.id, ligaId));
  // Sólo tras confirmar el cambio en la base soltamos los archivos viejos
  await Promise.all(reemplazadas.map(deleteImage));

  revalidatePath("/admin/personalizacion");
  return { ok: true };
}

export async function quitarImagen(formData: FormData): Promise<void> {
  const { ligaId } = await requireLigaAdmin();
  const cual = formData.get("cual");
  if (cual !== "logo" && cual !== "fondoRol" && cual !== "fondoOg" && cual !== "fondoCredencial") return;

  const actual = await db.query.ligas.findFirst({
    where: (l, { eq }) => eq(l.id, ligaId),
    columns: { logoUrl: true, fondoRolUrl: true, fondoOgUrl: true, fondoCredencialUrl: true },
  });

  const campo =
    cual === "logo" ? { logoUrl: null }
    : cual === "fondoRol" ? { fondoRolUrl: null }
    : cual === "fondoOg" ? { fondoOgUrl: null }
    : { fondoCredencialUrl: null };
  const urlVieja =
    cual === "logo" ? actual?.logoUrl
    : cual === "fondoRol" ? actual?.fondoRolUrl
    : cual === "fondoOg" ? actual?.fondoOgUrl
    : actual?.fondoCredencialUrl;
  await db.update(t.ligas).set({ ...campo, updatedAt: new Date() }).where(eq(t.ligas.id, ligaId));
  await deleteImage(urlVieja);

  revalidatePath("/admin/personalizacion");
}

// ── Banners de la liga (carrusel de su página pública) ──────────────────────

/** Enlace del banner: vacío, una URL http(s) o una ruta del propio sitio ("/…"). */
function parseEnlace(raw: FormDataEntryValue | null): { ok: true; valor: string | null } | { ok: false; error: string } {
  const v = String(raw ?? "").trim();
  if (!v) return { ok: true, valor: null };
  if (v.startsWith("/") && !v.startsWith("//")) return { ok: true, valor: v };
  const conProtocolo = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(conProtocolo);
    if (!u.hostname.includes(".")) throw new Error();
    return { ok: true, valor: u.toString() };
  } catch {
    return { ok: false, error: "El enlace no es válido. Ejemplo: https://www.mitienda.com" };
  }
}

async function revalidarBanners(ligaId: string) {
  const liga = await db.query.ligas.findFirst({ where: (l, { eq }) => eq(l.id, ligaId), columns: { slug: true } });
  revalidatePath("/admin/personalizacion");
  if (liga) revalidatePath(`/${liga.slug}`, "layout");
}

export async function crearBanner(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId } = await requireLigaAdmin();
  const imagen = formData.get("imagen");
  if (!(imagen instanceof File) || imagen.size === 0) return { error: "Elige la imagen del banner" };
  const enlace = parseEnlace(formData.get("enlace"));
  if (!enlace.ok) return { error: enlace.error };

  const actuales = await db.select({ orden: t.ligaBanners.orden }).from(t.ligaBanners)
    .where(eq(t.ligaBanners.ligaId, ligaId));
  if (actuales.length >= MAX_BANNERS) return { error: `Máximo ${MAX_BANNERS} banners; quita uno para agregar otro` };

  let url: string;
  try {
    url = await saveImage(imagen, `ligas/${ligaId}/banners`);
  } catch (e) {
    if (e instanceof UploadError) return { error: e.message };
    throw e;
  }
  const orden = actuales.length ? Math.max(...actuales.map((b) => b.orden)) + 1 : 0;
  await db.insert(t.ligaBanners).values({ ligaId, imagenUrl: url, enlace: enlace.valor, orden });
  await revalidarBanners(ligaId);
  return { ok: true };
}

/** Cambia el enlace y, si viene, la imagen de un banner. */
export async function actualizarBanner(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId } = await requireLigaAdmin();
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "Recarga la página e intenta de nuevo" };
  const enlace = parseEnlace(formData.get("enlace"));
  if (!enlace.ok) return { error: enlace.error };
  const actual = await db.query.ligaBanners.findFirst({
    where: (b, { and, eq }) => and(eq(b.id, id.data), eq(b.ligaId, ligaId)),
  });
  if (!actual) return { error: "Banner no encontrado" };

  const patch: { enlace: string | null; imagenUrl?: string } = { enlace: enlace.valor };
  const imagen = formData.get("imagen");
  try {
    if (imagen instanceof File && imagen.size > 0) patch.imagenUrl = await saveImage(imagen, `ligas/${ligaId}/banners`);
  } catch (e) {
    if (e instanceof UploadError) return { error: e.message };
    throw e;
  }
  await db.update(t.ligaBanners).set(patch).where(eq(t.ligaBanners.id, actual.id));
  if (patch.imagenUrl) await deleteImage(actual.imagenUrl);
  await revalidarBanners(ligaId);
  return { ok: true };
}

export async function eliminarBanner(formData: FormData): Promise<void> {
  const { ligaId } = await requireLigaAdmin();
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  const [borrado] = await db.delete(t.ligaBanners)
    .where(and(eq(t.ligaBanners.id, id.data), eq(t.ligaBanners.ligaId, ligaId)))
    .returning({ imagenUrl: t.ligaBanners.imagenUrl });
  if (borrado) await deleteImage(borrado.imagenUrl);
  await revalidarBanners(ligaId);
}

/** Sube o baja un banner una posición en el carrusel. */
export async function moverBanner(formData: FormData): Promise<void> {
  const { ligaId } = await requireLigaAdmin();
  const id = z.string().uuid().safeParse(formData.get("id"));
  const dir = formData.get("dir") === "arriba" ? -1 : 1;
  if (!id.success) return;
  const lista = await db.select({ id: t.ligaBanners.id }).from(t.ligaBanners)
    .where(eq(t.ligaBanners.ligaId, ligaId))
    .orderBy(asc(t.ligaBanners.orden), asc(t.ligaBanners.createdAt));
  const i = lista.findIndex((b) => b.id === id.data);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= lista.length) return;
  [lista[i], lista[j]] = [lista[j], lista[i]];
  await db.transaction(async (tx) => {
    for (let k = 0; k < lista.length; k++) {
      await tx.update(t.ligaBanners).set({ orden: k }).where(eq(t.ligaBanners.id, lista[k].id));
    }
  });
  await revalidarBanners(ligaId);
}
