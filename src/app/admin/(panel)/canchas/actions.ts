"use server";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, tables as t } from "@/db";
import { requireLigaAdmin } from "@/lib/authz";
import { parseMasiva, mensajeActivo, mensajeEliminados } from "@/lib/masivo";

const canchaSchema = z.object({
  nombre: z.string().trim().min(1, "Nombre requerido").max(120),
  direccion: z.string().trim().max(300).default(""),
  tipo: z.enum(["futbol_11", "futbol_7", "futbol_5"], { message: "Tipo inválido" }),
  superficie: z.enum(["pasto_natural", "pasto_sintetico", "cemento"], { message: "Superficie inválida" }),
  iluminacion: z.coerce.boolean(),
  activo: z.coerce.boolean(),
});

export type ActionState = {
  error?: string; ok?: boolean;
  /** Cancha recién creada (para usarla de inmediato, p. ej. al armar un torneo) */
  creado?: { id: string; nombre: string };
};

function parseForm(formData: FormData) {
  return canchaSchema.safeParse({
    nombre: formData.get("nombre"),
    direccion: formData.get("direccion") ?? "",
    tipo: formData.get("tipo"),
    superficie: formData.get("superficie"),
    iluminacion: formData.get("iluminacion") === "on",
    activo: formData.get("activo") === "on",
  });
}

export async function createCancha(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId } = await requireLigaAdmin();
  const parsed = parseForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const [creado] = await db.insert(t.canchas).values({ ...parsed.data, ligaId })
    .returning({ id: t.canchas.id, nombre: t.canchas.nombre });
  revalidatePath("/admin/canchas");
  revalidatePath("/admin/torneos", "layout");
  return { ok: true, creado };
}

export async function updateCancha(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId } = await requireLigaAdmin();
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "ID inválido" };
  const parsed = parseForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const res = await db
    .update(t.canchas)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(and(eq(t.canchas.id, id.data), eq(t.canchas.ligaId, ligaId)))
    .returning({ id: t.canchas.id });
  if (!res.length) return { error: "Cancha no encontrada" };
  revalidatePath("/admin/canchas");
  return { ok: true };
}

export async function deleteCancha(formData: FormData): Promise<void> {
  const { ligaId } = await requireLigaAdmin();
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return;
  await db.delete(t.canchas).where(and(eq(t.canchas.id, id.data), eq(t.canchas.ligaId, ligaId)));
  revalidatePath("/admin/canchas");
}

/**
 * Activar, desactivar o eliminar varios a la vez. Eliminar hace lo mismo que
 * uno por uno: se quita de sus torneos y sus partidos quedan sin asignar.
 */
export async function accionMasivaCanchas(
  _prev: ActionState & { mensaje?: string },
  formData: FormData
): Promise<ActionState & { mensaje?: string }> {
  const { ligaId } = await requireLigaAdmin();
  const parsed = parseMasiva(formData, ["activar", "desactivar", "eliminar"]);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const enLiga = await db.select({ id: t.canchas.id, activo: t.canchas.activo }).from(t.canchas)
    .where(and(inArray(t.canchas.id, parsed.data.ids), eq(t.canchas.ligaId, ligaId)));
  if (!enLiga.length) return { error: "No se encontraron; recarga la página" };
  const ids = enLiga.map((x) => x.id);
  const sust = { uno: "cancha", varios: "canchas", fem: true };

  if (parsed.data.accion === "eliminar") {
    const res = await db.delete(t.canchas).where(inArray(t.canchas.id, ids)).returning({ id: t.canchas.id });
    revalidatePath("/admin", "layout");
    return { ok: true, mensaje: mensajeEliminados(sust, res.length) };
  }

  const activo = parsed.data.accion === "activar";
  const cambian = enLiga.filter((x) => x.activo !== activo).map((x) => x.id);
  if (cambian.length) {
    await db.update(t.canchas).set({ activo, updatedAt: new Date() }).where(inArray(t.canchas.id, cambian));
  }
  revalidatePath("/admin/canchas");
  return { ok: true, mensaje: mensajeActivo(sust, cambian.length, enLiga.length - cambian.length, activo) };
}
