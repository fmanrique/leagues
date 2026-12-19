"use server";
import { revalidatePath } from "next/cache";
import { and, count, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { db, tables as t } from "@/db";
import { requireUser, requireLigaId, type SessionUser } from "@/lib/auth";
import { saveImage, deleteImage, UploadError } from "@/lib/storage";
import { emitirNotificacion } from "@/lib/notificaciones";
import { POSICIONES } from "@/lib/posiciones";
import { nombreCompleto } from "@/lib/format";

/** Posición opcional: "" = sin especificar. */
const posicionOpcional = z.enum(["", ...POSICIONES], { message: "Posición inválida" }).default("");

/** Número de playera opcional: vacío → null. */
const numeroSchema = z.preprocess(
  (v) => (v == null || (typeof v === "string" && v.trim() === "") ? null : v),
  z.coerce.number().int("Número inválido").min(0, "Número inválido").max(999, "Número inválido").nullable()
);

const jugadorSchema = z.object({
  equipoId: z.string().uuid("Equipo requerido"),
  nombre: z.string().trim().min(1, "Nombre requerido").max(120),
  apellidoPaterno: z.string().trim().max(120).default(""),
  apellidoMaterno: z.string().trim().max(120).default(""),
  fechaNacimiento: z
    .union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida")])
    .default(""),
  numero: numeroSchema,
  posicion: posicionOpcional,
  estatura: z.coerce.number().int().min(50, "Estatura inválida").max(250, "Estatura inválida").nullish(),
  peso: z.coerce.number().int().min(20, "Peso inválido").max(300, "Peso inválido").nullish(),
  sexo: z.enum(["hombre", "mujer"], { message: "Sexo inválido" }),
  activo: z.coerce.boolean(),
});

export type ActionState = { error?: string; ok?: boolean };

/** Sesión con permiso de gestión de jugadores (todos menos árbitro). */
async function requireJugadoresScope(): Promise<{ user: SessionUser; ligaId: string }> {
  const user = await requireUser(["superadmin", "admin_liga", "admin_equipo"]);
  const ligaId = await requireLigaId(user);
  return { user, ligaId };
}

function parseForm(formData: FormData) {
  return jugadorSchema.safeParse({
    equipoId: formData.get("equipoId"),
    nombre: formData.get("nombre"),
    apellidoPaterno: formData.get("apellidoPaterno") ?? "",
    apellidoMaterno: formData.get("apellidoMaterno") ?? "",
    fechaNacimiento: formData.get("fechaNacimiento") ?? "",
    numero: formData.get("numero"),
    posicion: formData.get("posicion") ?? "",
    estatura: formData.get("estatura") || null,
    peso: formData.get("peso") || null,
    sexo: formData.get("sexo"),
    activo: formData.get("activo") === "on",
  });
}

/**
 * Resuelve el equipo destino según el rol: admin_equipo SIEMPRE opera sobre su
 * propio equipo (ignora el form); superadmin/admin_liga sobre cualquier equipo
 * de la liga activa (se valida pertenencia en DB).
 */
async function resolveEquipoId(
  user: SessionUser,
  ligaId: string,
  requested: string
): Promise<{ equipoId?: string; error?: string }> {
  if (user.rol === "admin_equipo") {
    if (!user.equipoId) return { error: "Tu usuario no tiene equipo asignado" };
    return { equipoId: user.equipoId };
  }
  const equipo = await db.query.equipos.findFirst({
    where: (e, { eq: eqOp, and: andOp }) => andOp(eqOp(e.id, requested), eqOp(e.ligaId, ligaId)),
    columns: { id: true },
  });
  if (!equipo) return { error: "El equipo no pertenece a esta liga" };
  return { equipoId: equipo.id };
}

/** Verifica que el jugador exista y esté dentro del alcance del usuario. */
async function jugadorEnScope(user: SessionUser, ligaId: string, jugadorId: string): Promise<boolean> {
  if (user.rol === "admin_equipo" && !user.equipoId) return false;
  const rows = await db
    .select({ id: t.jugadores.id })
    .from(t.jugadores)
    .innerJoin(t.equipos, eq(t.jugadores.equipoId, t.equipos.id))
    .where(
      user.rol === "admin_equipo"
        ? and(eq(t.jugadores.id, jugadorId), eq(t.jugadores.equipoId, user.equipoId ?? ""))
        : and(eq(t.jugadores.id, jugadorId), eq(t.equipos.ligaId, ligaId))
    )
    .limit(1);
  return rows.length > 0;
}

export async function createJugador(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user, ligaId } = await requireJugadoresScope();
  const parsed = parseForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const scope = await resolveEquipoId(user, ligaId, parsed.data.equipoId);
  if (scope.error || !scope.equipoId) return { error: scope.error };

  let fotoUrl: string | null = null;
  try {
    const foto = formData.get("foto");
    if (foto instanceof File && foto.size > 0) {
      fotoUrl = await saveImage(foto, `ligas/${ligaId}/jugadores`);
    }
  } catch (e) {
    if (e instanceof UploadError) return { error: e.message };
    throw e;
  }

  const { fechaNacimiento, ...data } = parsed.data;
  await db.insert(t.jugadores).values({
    ...data,
    equipoId: scope.equipoId,
    fechaNacimiento: fechaNacimiento || null,
    fotoUrl,
    // Las altas del admin de equipo requieren visto bueno del admin de la liga
    aprobado: user.rol !== "admin_equipo",
  });
  if (user.rol === "admin_equipo") {
    const equipo = await db.query.equipos.findFirst({
      where: (e, { eq: eqOp }) => eqOp(e.id, scope.equipoId!),
      columns: { nombre: true },
    });
    await emitirNotificacion({
      ligaId,
      tipo: "jugador_pendiente",
      titulo: `Jugador por aprobar: ${data.nombre} ${data.apellidoPaterno}`.trim(),
      detalle: `Alta del equipo ${equipo?.nombre ?? ""}`.trim(),
      url: `/admin/jugadores?equipo=${scope.equipoId}&pendientes=1`,
    });
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}

const MAX_LOTE = 40;
const filaLoteSchema = z.object({
  nombre: z.string().trim().max(120),
  apellidoPaterno: z.string().trim().max(120).default(""),
  apellidoMaterno: z.string().trim().max(120).default(""),
  numero: z.union([z.string(), z.number()]).nullish(),
  posicion: posicionOpcional,
});

/**
 * Alta de varios jugadores de un equipo a la vez. Solo el nombre
 * es obligatorio; número y posición son opcionales. Los renglones vacíos se ignoran.
 */
export async function createJugadoresLote(_prev: ActionState, formData: FormData): Promise<ActionState & { creados?: number }> {
  const { user, ligaId } = await requireJugadoresScope();
  const scope = await resolveEquipoId(user, ligaId, String(formData.get("equipoId") ?? ""));
  if (scope.error || !scope.equipoId) return { error: scope.error ?? "Equipo requerido" };

  let crudas: unknown;
  try {
    crudas = JSON.parse(String(formData.get("filas") ?? "[]"));
  } catch {
    return { error: "No se pudo leer la lista; recarga la página" };
  }
  const filas = z.array(filaLoteSchema).max(200).safeParse(crudas);
  if (!filas.success) return { error: "La lista tiene datos inválidos" };

  const valores: (typeof t.jugadores.$inferInsert)[] = [];
  for (const [i, f] of filas.data.entries()) {
    const vacia = !f.nombre && !f.apellidoPaterno && !f.apellidoMaterno && !f.posicion && (f.numero == null || String(f.numero).trim() === "");
    if (vacia) continue;
    if (!f.nombre) return { error: `Renglón ${i + 1}: falta el nombre` };
    const numero = numeroSchema.safeParse(f.numero);
    if (!numero.success) return { error: `Renglón ${i + 1}: número inválido` };
    valores.push({
      equipoId: scope.equipoId,
      nombre: f.nombre,
      apellidoPaterno: f.apellidoPaterno,
      apellidoMaterno: f.apellidoMaterno,
      numero: numero.data,
      posicion: f.posicion,
      aprobado: user.rol !== "admin_equipo",
    });
  }
  if (!valores.length) return { error: "Escribe al menos un jugador" };
  if (valores.length > MAX_LOTE) return { error: `Máximo ${MAX_LOTE} jugadores por envío` };

  await db.insert(t.jugadores).values(valores);
  if (user.rol === "admin_equipo") {
    const equipo = await db.query.equipos.findFirst({
      where: (e, { eq: eqOp }) => eqOp(e.id, scope.equipoId!),
      columns: { nombre: true },
    });
    await emitirNotificacion({
      ligaId,
      tipo: "jugador_pendiente",
      titulo: valores.length === 1
        ? `Jugador por aprobar: ${valores[0].nombre} ${valores[0].apellidoPaterno ?? ""}`.trim()
        : `${valores.length} jugadores por aprobar`,
      detalle: `Alta del equipo ${equipo?.nombre ?? ""}`.trim(),
      url: `/admin/jugadores?equipo=${scope.equipoId}&pendientes=1`,
    });
  }
  revalidatePath("/admin", "layout");
  return { ok: true, creados: valores.length };
}

/** Datos mínimos del jugador para armar notificaciones al equipo. */
async function jugadorParaAviso(jugadorId: string) {
  return db.query.jugadores.findFirst({
    where: (j, { eq: eqOp }) => eqOp(j.id, jugadorId),
    columns: { nombre: true, apellidoPaterno: true, apellidoMaterno: true, equipoId: true, fotoUrl: true, fotoPendienteUrl: true, aprobado: true },
  });
}

export async function aprobarJugador(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser(["superadmin", "admin_liga"]);
  const ligaId = await requireLigaId(user);
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "No se pudo identificar al jugador; recarga la página" };
  if (!(await jugadorEnScope(user, ligaId, id.data))) return { error: "Jugador no encontrado" };
  const jugador = await jugadorParaAviso(id.data);
  if (!jugador) return { error: "Jugador no encontrado" };

  await db.update(t.jugadores).set({ aprobado: true, updatedAt: new Date() }).where(eq(t.jugadores.id, id.data));
  await emitirNotificacion({
    ligaId,
    paraEquipoId: jugador.equipoId,
    tipo: "jugador_aprobado",
    titulo: `Jugador aprobado: ${nombreCompleto(jugador)}`,
    detalle: "Ya aparece en la página pública y puede alinearse en fichas.",
    url: "/admin/jugadores",
  });
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** Rechaza (elimina) un jugador pendiente de aprobación. */
export async function rechazarJugador(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser(["superadmin", "admin_liga"]);
  const ligaId = await requireLigaId(user);
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "No se pudo identificar al jugador; recarga la página" };
  if (!(await jugadorEnScope(user, ligaId, id.data))) return { error: "Jugador no encontrado" };
  const jugador = await jugadorParaAviso(id.data);
  if (!jugador) return { error: "Jugador no encontrado" };
  if (jugador.aprobado) return { error: "Este jugador ya está aprobado; si es necesario, desactívalo o elimínalo" };

  await db.delete(t.jugadores).where(eq(t.jugadores.id, id.data));
  await deleteImage(jugador.fotoUrl);
  await deleteImage(jugador.fotoPendienteUrl);
  await emitirNotificacion({
    ligaId,
    paraEquipoId: jugador.equipoId,
    tipo: "jugador_rechazado",
    titulo: `Jugador rechazado: ${nombreCompleto(jugador)}`,
    detalle: "La liga no aprobó el alta. Contacta a la liga si tienes dudas.",
    url: "/admin/jugadores",
  });
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** Aprueba la foto propuesta por el equipo (pasa a ser la foto oficial). */
export async function aprobarFoto(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser(["superadmin", "admin_liga"]);
  const ligaId = await requireLigaId(user);
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "No se pudo identificar al jugador; recarga la página" };
  if (!(await jugadorEnScope(user, ligaId, id.data))) return { error: "Jugador no encontrado" };
  const jugador = await jugadorParaAviso(id.data);
  if (!jugador?.fotoPendienteUrl) return { error: "Este jugador no tiene foto por aprobar" };

  await db.update(t.jugadores)
    .set({ fotoUrl: jugador.fotoPendienteUrl, fotoPendienteUrl: null, updatedAt: new Date() })
    .where(eq(t.jugadores.id, id.data));
  await deleteImage(jugador.fotoUrl); // la foto anterior ya no se usa
  await emitirNotificacion({
    ligaId,
    paraEquipoId: jugador.equipoId,
    tipo: "foto_aprobada",
    titulo: `Foto aprobada: ${nombreCompleto(jugador)}`,
    detalle: "La nueva foto ya es la oficial del jugador.",
    url: "/admin/jugadores",
  });
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** Rechaza la foto propuesta (se descarta y se conserva la actual). */
export async function rechazarFoto(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser(["superadmin", "admin_liga"]);
  const ligaId = await requireLigaId(user);
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "No se pudo identificar al jugador; recarga la página" };
  if (!(await jugadorEnScope(user, ligaId, id.data))) return { error: "Jugador no encontrado" };
  const jugador = await jugadorParaAviso(id.data);
  if (!jugador?.fotoPendienteUrl) return { error: "Este jugador no tiene foto por aprobar" };

  await db.update(t.jugadores)
    .set({ fotoPendienteUrl: null, updatedAt: new Date() })
    .where(eq(t.jugadores.id, id.data));
  await deleteImage(jugador.fotoPendienteUrl);
  await emitirNotificacion({
    ligaId,
    paraEquipoId: jugador.equipoId,
    tipo: "foto_rechazada",
    titulo: `Foto rechazada: ${nombreCompleto(jugador)}`,
    detalle: "La liga no aprobó la foto propuesta; se conserva la actual.",
    url: "/admin/jugadores",
  });
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function updateJugador(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user, ligaId } = await requireJugadoresScope();
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "No se pudo identificar al jugador; recarga la página" };

  // Los cambios del admin de equipo no se aplican directo: quedan como
  // propuesta pendiente hasta que la liga los apruebe (igual que las altas)
  if (user.rol === "admin_equipo") {
    return proponerCambiosJugador(user, ligaId, id.data, formData);
  }

  const parsed = parseForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  if (!(await jugadorEnScope(user, ligaId, id.data))) return { error: "Jugador no encontrado" };
  const scope = await resolveEquipoId(user, ligaId, parsed.data.equipoId);
  if (scope.error || !scope.equipoId) return { error: scope.error };

  const [actual] = await db
    .select({ fotoUrl: t.jugadores.fotoUrl })
    .from(t.jugadores)
    .where(eq(t.jugadores.id, id.data));
  if (!actual) return { error: "Jugador no encontrado" };

  const patch: { fotoUrl?: string | null } = {};
  // Foto sustituida/quitada: se borra del storage después de confirmar el update
  let fotoVieja: string | null = null;
  try {
    const foto = formData.get("foto");
    if (foto instanceof File && foto.size > 0) {
      patch.fotoUrl = await saveImage(foto, `ligas/${ligaId}/jugadores`);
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
  await db
    .update(t.jugadores)
    .set({ ...data, ...patch, equipoId: scope.equipoId, fechaNacimiento: fechaNacimiento || null, updatedAt: new Date() })
    .where(eq(t.jugadores.id, id.data));
  // Sólo tras confirmar el cambio en la base soltamos el archivo viejo
  await deleteImage(fotoVieja);
  revalidatePath("/admin/jugadores");
  return { ok: true };
}

/** Campos del jugador que el equipo puede proponer cambiar (sin activo/equipo). */
const CAMPOS_PROPONIBLES = [
  "nombre", "apellidoPaterno", "apellidoMaterno", "fechaNacimiento",
  "numero", "posicion", "estatura", "peso", "sexo",
] as const;

/**
 * Cambios propuestos por el admin de equipo: el diff contra los datos
 * oficiales se guarda en `cambiosPendientes` (y la foto en `fotoPendienteUrl`)
 * hasta que la liga los apruebe o rechace.
 */
async function proponerCambiosJugador(
  user: SessionUser,
  ligaId: string,
  jugadorId: string,
  formData: FormData
): Promise<ActionState> {
  if (!(await jugadorEnScope(user, ligaId, jugadorId))) return { error: "Jugador no encontrado" };
  const parsed = parseForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const actual = await db.query.jugadores.findFirst({
    where: (j, { eq: eqOp }) => eqOp(j.id, jugadorId),
  });
  if (!actual) return { error: "Jugador no encontrado" };
  if (!actual.aprobado) {
    return { error: "Este jugador aún está pendiente de aprobación; su alta se revisa completa" };
  }

  // Diff contra los datos oficiales (solo lo que cambió)
  const { fechaNacimiento, activo: _activo, equipoId: _equipoId, ...data } = parsed.data;
  const propuesto: Record<string, string | number | null> = {
    ...data,
    fechaNacimiento: fechaNacimiento || null,
    estatura: data.estatura ?? null,
    peso: data.peso ?? null,
  };
  const cambios: Record<string, string | number | null> = {};
  for (const campo of CAMPOS_PROPONIBLES) {
    if ((propuesto[campo] ?? null) !== (actual[campo] ?? null)) cambios[campo] = propuesto[campo] ?? null;
  }

  const foto = formData.get("foto");
  const hayFoto = foto instanceof File && foto.size > 0;
  if (!Object.keys(cambios).length && !hayFoto) return { error: "No hay cambios que enviar" };

  let fotoPendienteUrl: string | null = null;
  if (hayFoto) {
    try {
      fotoPendienteUrl = await saveImage(foto, `ligas/${ligaId}/jugadores`);
    } catch (e) {
      if (e instanceof UploadError) return { error: e.message };
      throw e;
    }
  }

  await db.update(t.jugadores).set({
    // Un envío nuevo reemplaza la propuesta anterior completa
    ...(Object.keys(cambios).length ? { cambiosPendientes: cambios } : {}),
    ...(fotoPendienteUrl ? { fotoPendienteUrl } : {}),
    updatedAt: new Date(),
  }).where(eq(t.jugadores.id, jugadorId));
  if (fotoPendienteUrl) await deleteImage(actual.fotoPendienteUrl);

  const equipo = await db.query.equipos.findFirst({
    where: (e, { eq: eqOp }) => eqOp(e.id, actual.equipoId),
    columns: { nombre: true },
  });
  await emitirNotificacion({
    ligaId,
    tipo: "cambios_pendientes",
    titulo: `Cambios por aprobar: ${nombreCompleto(actual)}`,
    detalle: `${Object.keys(cambios).length ? "Datos" : ""}${Object.keys(cambios).length && hayFoto ? " y foto" : hayFoto ? "Foto" : ""} propuestos por el equipo ${equipo?.nombre ?? ""}`.trim(),
    url: `/admin/jugadores?equipo=${actual.equipoId}&pendientes=1`,
  });
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** Aplica los cambios propuestos por el equipo (pasan a ser los oficiales). */
export async function aprobarCambios(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser(["superadmin", "admin_liga"]);
  const ligaId = await requireLigaId(user);
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "No se pudo identificar al jugador; recarga la página" };
  if (!(await jugadorEnScope(user, ligaId, id.data))) return { error: "Jugador no encontrado" };
  const jugador = await db.query.jugadores.findFirst({ where: (j, { eq: eqOp }) => eqOp(j.id, id.data) });
  if (!jugador?.cambiosPendientes) return { error: "Este jugador no tiene cambios por aprobar" };

  const patch: Record<string, string | number | null> = {};
  for (const campo of CAMPOS_PROPONIBLES) {
    if (campo in jugador.cambiosPendientes) patch[campo] = jugador.cambiosPendientes[campo];
  }
  await db.update(t.jugadores)
    .set({ ...patch, cambiosPendientes: null, updatedAt: new Date() })
    .where(eq(t.jugadores.id, id.data));
  await emitirNotificacion({
    ligaId,
    paraEquipoId: jugador.equipoId,
    tipo: "cambios_aprobados",
    titulo: `Cambios aprobados: ${nombreCompleto(jugador)}`,
    detalle: "Los datos propuestos ya son los oficiales del jugador.",
    url: "/admin/jugadores",
  });
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** Descarta los cambios propuestos (se conservan los datos oficiales). */
export async function rechazarCambios(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser(["superadmin", "admin_liga"]);
  const ligaId = await requireLigaId(user);
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "No se pudo identificar al jugador; recarga la página" };
  if (!(await jugadorEnScope(user, ligaId, id.data))) return { error: "Jugador no encontrado" };
  const jugador = await db.query.jugadores.findFirst({ where: (j, { eq: eqOp }) => eqOp(j.id, id.data) });
  if (!jugador?.cambiosPendientes) return { error: "Este jugador no tiene cambios por aprobar" };

  await db.update(t.jugadores)
    .set({ cambiosPendientes: null, updatedAt: new Date() })
    .where(eq(t.jugadores.id, id.data));
  await emitirNotificacion({
    ligaId,
    paraEquipoId: jugador.equipoId,
    tipo: "cambios_rechazados",
    titulo: `Cambios rechazados: ${nombreCompleto(jugador)}`,
    detalle: "La liga no aprobó los cambios propuestos; se conservan los datos actuales.",
    url: "/admin/jugadores",
  });
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/**
 * Baja directa por el admin de equipo: el jugador se desactiva (conserva todo
 * su historial y deja de aparecer en público y fichas). Reactivarlo lo hace la
 * liga. Los jugadores nunca se borran por este camino.
 */
export async function bajaJugadorEquipo(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser(["admin_equipo"]);
  const ligaId = await requireLigaId(user);
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "No se pudo identificar al jugador; recarga la página" };
  if (!(await jugadorEnScope(user, ligaId, id.data))) return { error: "Jugador no encontrado" };
  const jugador = await db.query.jugadores.findFirst({ where: (j, { eq: eqOp }) => eqOp(j.id, id.data) });
  if (!jugador) return { error: "Jugador no encontrado" };
  if (!jugador.aprobado) return { error: "Este jugador aún está pendiente de alta; usa Eliminar para deshacerla" };
  if (!jugador.activo) return { error: "Este jugador ya está dado de baja" };

  await db.update(t.jugadores)
    .set({ activo: false, updatedAt: new Date() })
    .where(eq(t.jugadores.id, id.data));
  const equipo = await db.query.equipos.findFirst({
    where: (e, { eq: eqOp }) => eqOp(e.id, jugador.equipoId),
    columns: { nombre: true },
  });
  await emitirNotificacion({
    ligaId,
    tipo: "jugador_baja",
    titulo: `Baja de jugador: ${nombreCompleto(jugador)}`,
    detalle: `El equipo ${equipo?.nombre ?? ""} lo dio de baja; su historial se conserva`.trim(),
    url: `/admin/jugadores?equipo=${jugador.equipoId}`,
  });
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function deleteJugador(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { user, ligaId } = await requireJugadoresScope();
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "No se pudo identificar al jugador; recarga la página" };
  if (!(await jugadorEnScope(user, ligaId, id.data))) return { error: "Jugador no encontrado" };

  // El capitán solo puede deshacer sus propias altas pendientes; una vez
  // aprobado, la baja la maneja el administrador de la liga
  if (user.rol === "admin_equipo") {
    const [j] = await db.select({ aprobado: t.jugadores.aprobado }).from(t.jugadores)
      .where(eq(t.jugadores.id, id.data));
    if (j?.aprobado) {
      return { error: "Este jugador ya fue aprobado por la liga; para darlo de baja contacta al administrador de la liga" };
    }
  }

  // Guard: sus goles/tarjetas se borrarían en cascada y el marcador de esos
  // partidos quedaría inconsistente con la ficha (goleo y GF divergentes).
  const [[{ n: goles }], [{ n: tarjetas }]] = await Promise.all([
    db.select({ n: count() }).from(t.goles).where(eq(t.goles.jugadorId, id.data)),
    db.select({ n: count() }).from(t.tarjetas).where(eq(t.tarjetas.jugadorId, id.data)),
  ]);
  if (goles > 0 || tarjetas > 0) {
    return {
      error: `Este jugador tiene historial capturado (${goles} gol(es), ${tarjetas} tarjeta(s)). ` +
        `Eliminarlo dejaría fichas y marcadores inconsistentes. Desactívalo en su lugar ` +
        `(editar → quitar "Jugador activo").`,
    };
  }

  const res = await db.delete(t.jugadores).where(eq(t.jugadores.id, id.data))
    .returning({ fotoUrl: t.jugadores.fotoUrl, fotoPendienteUrl: t.jugadores.fotoPendienteUrl });
  if (res.length) {
    await deleteImage(res[0].fotoUrl);
    await deleteImage(res[0].fotoPendienteUrl);
  }
  revalidatePath("/admin/jugadores");
  return { ok: true };
}

const masivaSchema = z.object({
  accion: z.enum(["activar", "desactivar", "mover", "eliminar"]),
  ids: z.array(z.string().uuid()).min(1, "Selecciona al menos un jugador").max(1000, "Demasiados jugadores a la vez"),
});

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/**
 * Acciones sobre varios jugadores a la vez (solo admin de liga): activar,
 * desactivar, mover a otro equipo o eliminar. Al eliminar se respetan las
 * mismas reglas que uno por uno: con goles o tarjetas capturadas no se borra.
 */
export async function accionMasivaJugadores(
  _prev: ActionState & { mensaje?: string },
  formData: FormData
): Promise<ActionState & { mensaje?: string }> {
  const user = await requireUser(["superadmin", "admin_liga"]);
  const ligaId = await requireLigaId(user);
  const parsed = masivaSchema.safeParse({ accion: formData.get("accion"), ids: formData.getAll("ids") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { accion } = parsed.data;

  // Solo jugadores de esta liga
  const enLiga = await db
    .select({ id: t.jugadores.id, equipoId: t.jugadores.equipoId, activo: t.jugadores.activo })
    .from(t.jugadores)
    .innerJoin(t.equipos, eq(t.jugadores.equipoId, t.equipos.id))
    .where(and(inArray(t.jugadores.id, parsed.data.ids), eq(t.equipos.ligaId, ligaId)));
  if (!enLiga.length) return { error: "Jugadores no encontrados; recarga la página" };
  const ids = enLiga.map((j) => j.id);
  const ahora = new Date();

  if (accion === "activar" || accion === "desactivar") {
    const activo = accion === "activar";
    const cambian = enLiga.filter((j) => j.activo !== activo).map((j) => j.id);
    if (cambian.length) {
      await db.update(t.jugadores).set({ activo, updatedAt: ahora }).where(inArray(t.jugadores.id, cambian));
    }
    const yaEstaban = enLiga.length - cambian.length;
    revalidatePath("/admin", "layout");
    return {
      ok: true,
      mensaje: `${plural(cambian.length, "jugador", "jugadores")} ${activo ? "activado" : "desactivado"}${cambian.length === 1 ? "" : "s"}` +
        (yaEstaban ? ` (${yaEstaban} ya estaba${yaEstaban === 1 ? "" : "n"} ${activo ? "activo" : "inactivo"}${yaEstaban === 1 ? "" : "s"})` : "") + ".",
    };
  }

  if (accion === "mover") {
    const destino = z.string().uuid().safeParse(formData.get("equipoId"));
    if (!destino.success) return { error: "Elige el equipo destino" };
    const equipo = await db.query.equipos.findFirst({
      where: (e, { eq: eqOp, and: andOp }) => andOp(eqOp(e.id, destino.data), eqOp(e.ligaId, ligaId)),
      columns: { id: true, nombre: true },
    });
    if (!equipo) return { error: "El equipo no pertenece a esta liga" };
    const res = await db.update(t.jugadores)
      .set({ equipoId: equipo.id, updatedAt: ahora })
      .where(and(inArray(t.jugadores.id, ids), ne(t.jugadores.equipoId, equipo.id)))
      .returning({ id: t.jugadores.id });
    revalidatePath("/admin", "layout");
    const yaEstaban = enLiga.length - res.length;
    return {
      ok: true,
      mensaje: `${plural(res.length, "jugador movido", "jugadores movidos")} a ${equipo.nombre}` +
        (yaEstaban ? ` (${yaEstaban} ya estaba${yaEstaban === 1 ? "" : "n"} en ese equipo)` : "") + ".",
    };
  }

  // eliminar: los que tienen goles o tarjetas se conservan (se sugiere desactivarlos)
  const [conGoles, conTarjetas] = await Promise.all([
    db.selectDistinct({ id: t.goles.jugadorId }).from(t.goles).where(inArray(t.goles.jugadorId, ids)),
    db.selectDistinct({ id: t.tarjetas.jugadorId }).from(t.tarjetas).where(inArray(t.tarjetas.jugadorId, ids)),
  ]);
  const conHistorial = new Set([...conGoles, ...conTarjetas].map((r) => r.id));
  const borrables = ids.filter((id) => !conHistorial.has(id));
  if (!borrables.length) {
    return { error: "Ninguno se puede eliminar: todos tienen goles o tarjetas capturadas. Desactívalos en su lugar." };
  }
  const res = await db.delete(t.jugadores).where(inArray(t.jugadores.id, borrables))
    .returning({ fotoUrl: t.jugadores.fotoUrl, fotoPendienteUrl: t.jugadores.fotoPendienteUrl });
  for (const r of res) {
    await deleteImage(r.fotoUrl);
    await deleteImage(r.fotoPendienteUrl);
  }
  revalidatePath("/admin", "layout");
  return {
    ok: true,
    mensaje: `${plural(res.length, "jugador eliminado", "jugadores eliminados")}` +
      (conHistorial.size ? `; ${plural(conHistorial.size, "no se eliminó", "no se eliminaron")} por tener historial (desactívalo${conHistorial.size === 1 ? "" : "s"} en su lugar)` : "") + ".",
  };
}

/**
 * Fusiona jugadores duplicados en uno solo (el que la liga elige conservar):
 * sus goles, tarjetas y plantillas de torneo pasan al que se conserva, los
 * datos vacíos de éste se completan con los de los duplicados, y los
 * duplicados se eliminan. El jugador queda en el equipo del que se conserva.
 */
export async function fusionarJugadores(
  _prev: ActionState & { mensaje?: string },
  formData: FormData
): Promise<ActionState & { mensaje?: string }> {
  const user = await requireUser(["superadmin", "admin_liga"]);
  const ligaId = await requireLigaId(user);
  const parsed = z.object({
    ids: z.array(z.string().uuid()).min(2, "Selecciona al menos 2 jugadores para fusionar").max(10, "Fusiona máximo 10 a la vez"),
    principal: z.string().uuid("Elige cuál registro conservar"),
  }).safeParse({ ids: formData.getAll("ids"), principal: formData.get("principal") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { principal } = parsed.data;
  if (!parsed.data.ids.includes(principal)) return { error: "Elige cuál registro conservar" };

  const jugadores = await db
    .select({ j: t.jugadores })
    .from(t.jugadores)
    .innerJoin(t.equipos, eq(t.jugadores.equipoId, t.equipos.id))
    .where(and(inArray(t.jugadores.id, parsed.data.ids), eq(t.equipos.ligaId, ligaId)));
  if (jugadores.length !== new Set(parsed.data.ids).size) return { error: "Jugadores no encontrados; recarga la página" };
  const base = jugadores.find((x) => x.j.id === principal)!.j;
  const dups = jugadores.map((x) => x.j).filter((j) => j.id !== principal);
  const dupIds = dups.map((j) => j.id);

  // Datos vacíos del que se conserva: se toman del primer duplicado que los tenga
  const vacio = (v: unknown) => v == null || v === "";
  const llenar = <K extends "apellidoPaterno" | "apellidoMaterno" | "fechaNacimiento" | "estatura" | "peso" | "sexo" | "numero" | "posicion" | "fotoUrl">(k: K) =>
    vacio(base[k]) ? dups.find((d) => !vacio(d[k]))?.[k] ?? base[k] : base[k];
  const fotoUrl = llenar("fotoUrl");
  const patch = {
    apellidoPaterno: llenar("apellidoPaterno"),
    apellidoMaterno: llenar("apellidoMaterno"),
    fechaNacimiento: llenar("fechaNacimiento"),
    estatura: llenar("estatura"),
    peso: llenar("peso"),
    sexo: llenar("sexo"),
    numero: llenar("numero"),
    posicion: llenar("posicion"),
    fotoUrl,
    // Si alguno estaba activo o aprobado, el registro unido también
    activo: base.activo || dups.some((d) => d.activo),
    aprobado: base.aprobado || dups.some((d) => d.aprobado),
    updatedAt: new Date(),
  };

  const [{ n: goles }] = await db.select({ n: count() }).from(t.goles).where(inArray(t.goles.jugadorId, dupIds));
  const [{ n: tarjetas }] = await db.select({ n: count() }).from(t.tarjetas).where(inArray(t.tarjetas.jugadorId, dupIds));

  await db.transaction(async (tx) => {
    await tx.update(t.goles).set({ jugadorId: principal }).where(inArray(t.goles.jugadorId, dupIds));
    await tx.update(t.tarjetas).set({ jugadorId: principal }).where(inArray(t.tarjetas.jugadorId, dupIds));
    // Plantillas de torneos cerrados: el que se conserva toma el lugar de los duplicados
    const plantillas = await tx.select({ torneoId: t.torneoJugadores.torneoId, equipoId: t.torneoJugadores.equipoId })
      .from(t.torneoJugadores).where(inArray(t.torneoJugadores.jugadorId, dupIds));
    if (plantillas.length) {
      await tx.insert(t.torneoJugadores)
        .values(plantillas.map((p) => ({ ...p, jugadorId: principal })))
        .onConflictDoNothing();
    }
    await tx.update(t.jugadores).set(patch).where(eq(t.jugadores.id, principal));
    await tx.delete(t.jugadores).where(inArray(t.jugadores.id, dupIds));
  });

  // Fotos de los duplicados que ya no usa nadie
  const huerfanas = dups.flatMap((d) => [d.fotoUrl, d.fotoPendienteUrl]).filter((u) => u && u !== fotoUrl);
  await Promise.all(huerfanas.map(deleteImage));

  revalidatePath("/admin", "layout");
  const movidos = [goles && plural(goles, "gol", "goles"), tarjetas && plural(tarjetas, "tarjeta", "tarjetas")].filter(Boolean).join(" y ");
  return {
    ok: true,
    mensaje: `${plural(jugadores.length, "registro", "registros")} fusionados en ${nombreCompleto(base)}` +
      (movidos ? `: se le pasaron ${movidos}.` : "."),
  };
}
