"use server";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, tables as t } from "@/db";
import { requireLigaAdmin } from "@/lib/authz";
import { parseMasiva, mensajeActivo, mensajeEliminados } from "@/lib/masivo";
import { saveImage, deleteImage, UploadError } from "@/lib/storage";

const arbitroSchema = z.object({
  nombre: z.string().trim().min(1, "Nombre requerido").max(120),
  apellido: z.string().trim().max(120).default(""),
  fechaNacimiento: z
    .union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida")])
    .default(""),
  sexo: z.enum(["hombre", "mujer"], { message: "Sexo inválido" }),
  telefono: z.string().trim().max(32).default(""),
  email: z.union([z.literal(""), z.string().trim().email("Email inválido").max(160)]).default(""),
  activo: z.coerce.boolean(),
});

export type ActionState = {
  error?: string; ok?: boolean;
  /** Árbitro recién creado (para agregarlo de inmediato, p. ej. al armar un torneo) */
  creado?: { id: string; nombre: string };
};

function parseForm(formData: FormData) {
  return arbitroSchema.safeParse({
    nombre: formData.get("nombre"),
    apellido: formData.get("apellido") ?? "",
    fechaNacimiento: formData.get("fechaNacimiento") ?? "",
    sexo: formData.get("sexo"),
    telefono: formData.get("telefono") ?? "",
    email: formData.get("email") ?? "",
    activo: formData.get("activo") === "on",
  });
}

export async function createArbitro(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId } = await requireLigaAdmin();
  const parsed = parseForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  let fotoUrl: string | null = null;
  try {
    const foto = formData.get("foto");
    if (foto instanceof File && foto.size > 0) {
      fotoUrl = await saveImage(foto, `ligas/${ligaId}/arbitros`);
    }
  } catch (e) {
    if (e instanceof UploadError) return { error: e.message };
    throw e;
  }

  const { fechaNacimiento, ...data } = parsed.data;
  const [nuevo] = await db.insert(t.arbitros).values({ ...data, ligaId, fechaNacimiento: fechaNacimiento || null, fotoUrl })
    .returning({ id: t.arbitros.id, nombre: t.arbitros.nombre, apellido: t.arbitros.apellido });
  revalidatePath("/admin/arbitros");
  revalidatePath("/admin/torneos", "layout");
  return { ok: true, creado: { id: nuevo.id, nombre: `${nuevo.nombre} ${nuevo.apellido}`.trim() } };
}

export async function updateArbitro(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId } = await requireLigaAdmin();
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "ID inválido" };
  const parsed = parseForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const [actual] = await db
    .select({ fotoUrl: t.arbitros.fotoUrl })
    .from(t.arbitros)
    .where(and(eq(t.arbitros.id, id.data), eq(t.arbitros.ligaId, ligaId)));
  if (!actual) return { error: "Árbitro no encontrado" };

  const patch: { fotoUrl?: string | null } = {};
  // Foto sustituida/quitada: se borra del storage después de confirmar el update
  let fotoVieja: string | null = null;
  try {
    const foto = formData.get("foto");
    if (foto instanceof File && foto.size > 0) {
      patch.fotoUrl = await saveImage(foto, `ligas/${ligaId}/arbitros`);
      fotoVieja = actual.fotoUrl;
    } else if (formData.get("fotoQuitar") === "on") {
      patch.fotoUrl = null;
      fotoVieja = actual.fotoUrl;
    }
  } catch (e) {
    if (e instanceof UploadError) return { error: e.message };
    throw e;
  }

  const { fechaNacimiento, ...data } = parsed.data;
  const res = await db
    .update(t.arbitros)
    .set({ ...data, ...patch, fechaNacimiento: fechaNacimiento || null, updatedAt: new Date() })
    .where(and(eq(t.arbitros.id, id.data), eq(t.arbitros.ligaId, ligaId)))
    .returning({ id: t.arbitros.id });
  if (!res.length) return { error: "Árbitro no encontrado" };
  // Sólo tras confirmar el cambio en la base soltamos el archivo viejo
  await deleteImage(fotoVieja);
  revalidatePath("/admin/arbitros");
  return { ok: true };
}

export async function deleteArbitro(formData: FormData): Promise<void> {
  const { ligaId } = await requireLigaAdmin();
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  const res = await db.delete(t.arbitros)
    .where(and(eq(t.arbitros.id, id.data), eq(t.arbitros.ligaId, ligaId)))
    .returning({ fotoUrl: t.arbitros.fotoUrl });
  if (res.length) await deleteImage(res[0].fotoUrl);
  revalidatePath("/admin/arbitros");
}

/**
 * Activar, desactivar o eliminar varios a la vez. Eliminar hace lo mismo que
 * uno por uno: se quita de sus torneos y sus partidos quedan sin asignar.
 */
export async function accionMasivaArbitros(
  _prev: ActionState & { mensaje?: string },
  formData: FormData
): Promise<ActionState & { mensaje?: string }> {
  const { ligaId } = await requireLigaAdmin();
  const parsed = parseMasiva(formData, ["activar", "desactivar", "eliminar"]);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const enLiga = await db.select({ id: t.arbitros.id, activo: t.arbitros.activo }).from(t.arbitros)
    .where(and(inArray(t.arbitros.id, parsed.data.ids), eq(t.arbitros.ligaId, ligaId)));
  if (!enLiga.length) return { error: "No se encontraron; recarga la página" };
  const ids = enLiga.map((x) => x.id);
  const sust = { uno: "árbitro", varios: "árbitros" };

  if (parsed.data.accion === "eliminar") {
    const res = await db.delete(t.arbitros).where(inArray(t.arbitros.id, ids)).returning({ fotoUrl: t.arbitros.fotoUrl });
  for (const r of res) await deleteImage(r.fotoUrl);
    revalidatePath("/admin", "layout");
    return { ok: true, mensaje: mensajeEliminados(sust, res.length) };
  }

  const activo = parsed.data.accion === "activar";
  const cambian = enLiga.filter((x) => x.activo !== activo).map((x) => x.id);
  if (cambian.length) {
    await db.update(t.arbitros).set({ activo, updatedAt: new Date() }).where(inArray(t.arbitros.id, cambian));
  }
  revalidatePath("/admin/arbitros");
  return { ok: true, mensaje: mensajeActivo(sust, cambian.length, enLiga.length - cambian.length, activo) };
}
