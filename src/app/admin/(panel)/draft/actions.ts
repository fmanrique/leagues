"use server";
import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db, tables as t } from "@/db";
import { requireLigaAdmin, requirePanelUser } from "@/lib/authz";
import { emitirNotificacion } from "@/lib/notificaciones";
import { fmtFechaMedia, hoyMexico, nombreCompleto } from "@/lib/format";

export type ActionState = { error?: string; ok?: boolean };

const URL_DRAFT = "/admin/draft";
const idSchema = z.string().uuid();

/** Liga o capitán con equipo; los árbitros no participan en el draft. */
async function requireDraft() {
  const { user, ligaId } = await requirePanelUser();
  const esLiga = user.rol === "superadmin" || user.rol === "admin_liga";
  const equipoId = user.rol === "admin_equipo" ? user.equipoId ?? null : null;
  return { ligaId, esLiga, equipoId, permitido: esLiga || equipoId != null };
}

async function draftAbierto(ligaId: string): Promise<boolean> {
  const liga = await db.query.ligas.findFirst({
    where: (l, { eq: eqOp }) => eqOp(l.id, ligaId), columns: { draftCierre: true },
  });
  return liga?.draftCierre != null && liga.draftCierre >= hoyMexico();
}
const CERRADO = "El draft está cerrado. La liga define cuándo se abre";

async function nombreEquipo(id: string): Promise<string> {
  return (await db.query.equipos.findFirst({ where: (e, { eq: eqOp }) => eqOp(e.id, id), columns: { nombre: true } }))?.nombre ?? "Un equipo";
}

/** Transferible de la liga con su jugador, o null. */
async function cargar(ligaId: string, id: string) {
  const [row] = await db.select({
    id: t.transferibles.id, estado: t.transferibles.estado, equipoId: t.transferibles.equipoId,
    jugadorId: t.jugadores.id, equipoActual: t.jugadores.equipoId, activo: t.jugadores.activo, numero: t.jugadores.numero,
    nombre: t.jugadores.nombre, apellidoPaterno: t.jugadores.apellidoPaterno, apellidoMaterno: t.jugadores.apellidoMaterno,
  }).from(t.transferibles).innerJoin(t.jugadores, eq(t.transferibles.jugadorId, t.jugadores.id))
    .where(and(eq(t.transferibles.id, id), eq(t.transferibles.ligaId, ligaId)));
  return row ?? null;
}

/** La liga abre el draft (o cambia su fecha de cierre); sin fecha, lo cierra. */
export async function guardarCierre(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId } = await requireLigaAdmin();
  const cerrar = formData.get("cerrar") === "1";
  const fecha = String(formData.get("fechaCierre") ?? "");
  if (!cerrar) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(fecha))) return { error: "Elige la fecha de cierre" };
    if (fecha < hoyMexico()) return { error: "La fecha de cierre no puede ser anterior a hoy" };
  }
  const estabaAbierto = await draftAbierto(ligaId);
  await db.update(t.ligas).set({ draftCierre: cerrar ? null : fecha }).where(eq(t.ligas.id, ligaId));
  if (!cerrar && !estabaAbierto) {
    const equipos = await db.select({ id: t.equipos.id }).from(t.equipos)
      .where(and(eq(t.equipos.ligaId, ligaId), eq(t.equipos.activo, true)));
    if (equipos.length) {
      await db.insert(t.notificaciones).values(equipos.map((e) => ({
        ligaId, paraEquipoId: e.id, tipo: "draft_abierto", titulo: "El draft de jugadores está abierto",
        detalle: `Publica y solicita jugadores hasta el ${fmtFechaMedia(fecha)}`, url: URL_DRAFT,
      })));
    }
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** Pone a un jugador en el draft: su equipo (los suyos) o la liga (cualquiera). */
export async function publicarJugador(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId, esLiga, equipoId, permitido } = await requireDraft();
  if (!permitido) return { error: "Sin permiso para usar el draft" };
  const id = idSchema.safeParse(formData.get("jugadorId"));
  if (!id.success) return { error: "Elige un jugador" };
  const nota = String(formData.get("nota") ?? "").trim().slice(0, 300);
  if (!(await draftAbierto(ligaId))) return { error: CERRADO };

  const [j] = await db.select({
    id: t.jugadores.id, equipoId: t.jugadores.equipoId, activo: t.jugadores.activo, aprobado: t.jugadores.aprobado,
    nombre: t.jugadores.nombre, apellidoPaterno: t.jugadores.apellidoPaterno, apellidoMaterno: t.jugadores.apellidoMaterno,
    equipo: t.equipos.nombre,
  }).from(t.jugadores).innerJoin(t.equipos, eq(t.jugadores.equipoId, t.equipos.id))
    .where(and(eq(t.jugadores.id, id.data), eq(t.equipos.ligaId, ligaId)));
  if (!j || (!esLiga && j.equipoId !== equipoId)) return { error: "El jugador no es de tu equipo" };
  if (!j.activo || !j.aprobado) return { error: "Solo se pueden publicar jugadores activos y aprobados" };

  const publicado = await db.transaction(async (tx) => {
    // Una publicación vieja (el jugador cambió de equipo por fuera del draft) ya no cuenta
    await tx.delete(t.transferibles).where(and(
      eq(t.transferibles.jugadorId, j.id), eq(t.transferibles.estado, "disponible"), ne(t.transferibles.equipoId, j.equipoId)));
    return tx.insert(t.transferibles).values({ ligaId, jugadorId: j.id, equipoId: j.equipoId, nota })
      .onConflictDoNothing().returning({ id: t.transferibles.id });
  });
  if (!publicado.length) return { error: "Este jugador ya está en el draft" };
  await emitirNotificacion({
    ligaId, paraEquipoId: esLiga ? j.equipoId : null, tipo: "draft_jugador",
    titulo: `${nombreCompleto(j)} está en el draft`,
    detalle: esLiga ? "La liga publicó a tu jugador como transferible" : `Lo publicó ${j.equipo}`, url: URL_DRAFT,
  });
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** Quita del draft a un jugador disponible y avisa a quienes lo solicitaron. */
export async function retirarJugador(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId, esLiga, equipoId, permitido } = await requireDraft();
  const id = idSchema.safeParse(formData.get("id"));
  if (!permitido || !id.success) return { error: "Sin permiso" };
  const tr = await cargar(ligaId, id.data);
  if (!tr || (!esLiga && tr.equipoId !== equipoId)) return { error: "El jugador no es de tu equipo" };
  const pendientes = await db.select({ equipoId: t.transferibleSolicitudes.equipoId }).from(t.transferibleSolicitudes)
    .where(and(eq(t.transferibleSolicitudes.transferibleId, tr.id), eq(t.transferibleSolicitudes.estado, "pendiente")));
  const borrados = await db.delete(t.transferibles)
    .where(and(eq(t.transferibles.id, tr.id), eq(t.transferibles.estado, "disponible"))).returning({ id: t.transferibles.id });
  if (!borrados.length) return { error: "Este jugador ya fue fichado" };
  for (const s of pendientes) {
    await emitirNotificacion({
      ligaId, paraEquipoId: s.equipoId, tipo: "draft_decision",
      titulo: `${nombreCompleto(tr)} salió del draft`, detalle: "Tu solicitud quedó sin efecto", url: URL_DRAFT,
    });
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** Un equipo solicita a un jugador disponible de otro equipo. */
export async function solicitarJugador(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId, equipoId } = await requireDraft();
  if (!equipoId) return { error: "Las solicitudes las hace el capitán de cada equipo" };
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { error: "Jugador no encontrado" };
  if (!(await draftAbierto(ligaId))) return { error: CERRADO };
  const tr = await cargar(ligaId, id.data);
  if (!tr || tr.estado !== "disponible" || !tr.activo || tr.equipoActual !== tr.equipoId) return { error: "Este jugador ya no está disponible" };
  if (tr.equipoId === equipoId) return { error: "Este jugador ya es de tu equipo" };
  const mensaje = String(formData.get("mensaje") ?? "").trim().slice(0, 300);
  const nueva = await db.insert(t.transferibleSolicitudes).values({ transferibleId: tr.id, equipoId, mensaje })
    .onConflictDoNothing().returning({ id: t.transferibleSolicitudes.id });
  if (!nueva.length) return { error: "Tu equipo ya solicitó a este jugador" };
  const equipo = await nombreEquipo(equipoId);
  for (const para of [tr.equipoId, null]) {
    await emitirNotificacion({
      ligaId, paraEquipoId: para, tipo: "draft_solicitud",
      titulo: `${equipo} quiere a ${nombreCompleto(tr)}`, detalle: mensaje || "Registra la decisión del jugador en el Draft", url: URL_DRAFT,
    });
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** El equipo retira su solicitud mientras siga pendiente. */
export async function cancelarSolicitud(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId, equipoId } = await requireDraft();
  const id = idSchema.safeParse(formData.get("id"));
  if (!equipoId || !id.success) return { error: "Sin permiso" };
  const tr = await cargar(ligaId, id.data);
  if (!tr) return { error: "Jugador no encontrado" };
  await db.delete(t.transferibleSolicitudes).where(and(
    eq(t.transferibleSolicitudes.transferibleId, tr.id), eq(t.transferibleSolicitudes.equipoId, equipoId),
    eq(t.transferibleSolicitudes.estado, "pendiente")));
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/**
 * Registra la decisión del jugador sobre una solicitud (la liga o su equipo
 * actual). Si acepta, cambia de equipo y las demás solicitudes se cierran.
 */
export async function registrarDecision(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId, esLiga, equipoId, permitido } = await requireDraft();
  const solId = idSchema.safeParse(formData.get("solicitudId"));
  const acepta = formData.get("decision") === "acepta";
  if (!permitido || !solId.success) return { error: "Sin permiso" };
  const sol = await db.query.transferibleSolicitudes.findFirst({ where: (s, { eq: eqOp }) => eqOp(s.id, solId.data) });
  const tr = sol ? await cargar(ligaId, sol.transferibleId) : null;
  if (!sol || !tr) return { error: "La solicitud ya no existe" };
  if (!esLiga && tr.equipoId !== equipoId) return { error: "La decisión la registra la liga o el equipo del jugador" };
  if (tr.estado !== "disponible") return { error: "Este jugador ya fue fichado" };
  if (sol.estado !== "pendiente") return { error: "Esta solicitud ya tiene una decisión" };
  const nombre = nombreCompleto(tr);

  if (!acepta) {
    await db.update(t.transferibleSolicitudes).set({ estado: "rechazada" }).where(eq(t.transferibleSolicitudes.id, sol.id));
    await emitirNotificacion({
      ligaId, paraEquipoId: sol.equipoId, tipo: "draft_decision",
      titulo: `${nombre} no aceptó tu solicitud`, url: URL_DRAFT,
    });
    revalidatePath("/admin", "layout");
    return { ok: true };
  }

  const destino = await db.query.equipos.findFirst({
    where: (e, { and: andOp, eq: eqOp }) => andOp(eqOp(e.id, sol.equipoId), eqOp(e.ligaId, ligaId), eqOp(e.activo, true)),
    columns: { id: true, nombre: true },
  });
  if (!destino) return { error: "El equipo que lo solicitó ya no está activo" };
  if (!tr.activo || tr.equipoActual !== tr.equipoId) return { error: "El jugador ya no está en el equipo que lo publicó" };

  const otras = await db.transaction(async (tx) => {
    // Condicionado al estado: si dos personas registran a la vez, solo gana una
    const hecho = await tx.update(t.transferibles)
      .set({ estado: "fichado", equipoDestinoId: destino.id, fichadoAt: new Date() })
      .where(and(eq(t.transferibles.id, tr.id), eq(t.transferibles.estado, "disponible"))).returning({ id: t.transferibles.id });
    if (!hecho.length) return null;
    await tx.update(t.transferibleSolicitudes).set({ estado: "aceptada" }).where(eq(t.transferibleSolicitudes.id, sol.id));
    const cerradas = await tx.update(t.transferibleSolicitudes).set({ estado: "rechazada" })
      .where(and(eq(t.transferibleSolicitudes.transferibleId, tr.id), eq(t.transferibleSolicitudes.estado, "pendiente")))
      .returning({ equipoId: t.transferibleSolicitudes.equipoId });
    // Su número se conserva solo si está libre en el equipo nuevo
    const ocupado = tr.numero == null ? [] : await tx.select({ id: t.jugadores.id }).from(t.jugadores)
      .where(and(eq(t.jugadores.equipoId, destino.id), eq(t.jugadores.numero, tr.numero), eq(t.jugadores.activo, true))).limit(1);
    await tx.update(t.jugadores)
      .set({ equipoId: destino.id, updatedAt: new Date(), ...(ocupado.length ? { numero: null } : {}) })
      .where(eq(t.jugadores.id, tr.jugadorId));
    return cerradas;
  });
  if (!otras) return { error: "Este jugador ya fue fichado" };

  await emitirNotificacion({
    ligaId, paraEquipoId: destino.id, tipo: "draft_decision",
    titulo: `${nombre} ya es de tu equipo`, detalle: "Aceptó tu solicitud del draft", url: "/admin/jugadores",
  });
  for (const para of [esLiga ? tr.equipoId : null, ...otras.map((o) => o.equipoId)]) {
    await emitirNotificacion({
      ligaId, paraEquipoId: para, tipo: "draft_decision", titulo: `${nombre} fichó con ${destino.nombre}`, url: URL_DRAFT,
    });
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}
