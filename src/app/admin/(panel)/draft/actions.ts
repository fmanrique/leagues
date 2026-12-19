"use server";
import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db, tables as t } from "@/db";
import { requireLigaAdmin, requirePanelUser } from "@/lib/authz";
import { emitirAEquipos, emitirNotificacion } from "@/lib/notificaciones";
import { POSICIONES } from "@/lib/posiciones";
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

/** Lo que se captura al publicar o editar: posición que busca, goles recibidos y nota. */
function leerPublicacion(formData: FormData): { error: string } | { posicion: string; golesRecibidos: number | null; nota: string } {
  const nota = String(formData.get("nota") ?? "").trim().slice(0, 300);
  const posicion = POSICIONES.find((p) => p === formData.get("posicion"));
  if (!posicion) return { error: "Elige en qué posición quiere jugar" };
  if (posicion !== "Portero") return { posicion, golesRecibidos: null, nota };

  // Busca jugar de portero: sus goles recibidos solo se indican si ya juega
  // de portero en su equipo; si juega en otra posición, no son suyos
  const juega = formData.get("juegaPortero");
  if (juega !== "si" && juega !== "no") return { error: "Indica si juega de portero en su equipo" };
  if (juega === "no") return { posicion, golesRecibidos: null, nota };
  const valor = String(formData.get("golesRecibidos") ?? "").trim();
  if (!/^\d{1,3}$/.test(valor)) return { error: "Indica sus goles recibidos (de 0 a 999)" };
  return { posicion, golesRecibidos: Number(valor), nota };
}

type Contexto = Awaited<ReturnType<typeof requireDraft>>;

/**
 * Publica a un jugador en el draft y avisa; también lo usa Sugerir jugador, que
 * manda su propio aviso al equipo que busca (`sinAviso`).
 */
async function publicar({ ligaId, esLiga, equipoId }: Contexto, formData: FormData, sinAviso: string[] = []): Promise<{ error: string } | { id: string }> {
  const id = idSchema.safeParse(formData.get("jugadorId"));
  if (!id.success) return { error: "Elige un jugador" };
  const [j] = await db.select({
    id: t.jugadores.id, equipoId: t.jugadores.equipoId, activo: t.jugadores.activo, aprobado: t.jugadores.aprobado,
    nombre: t.jugadores.nombre, apellidoPaterno: t.jugadores.apellidoPaterno, apellidoMaterno: t.jugadores.apellidoMaterno,
    equipo: t.equipos.nombre,
  }).from(t.jugadores).innerJoin(t.equipos, eq(t.jugadores.equipoId, t.equipos.id))
    .where(and(eq(t.jugadores.id, id.data), eq(t.equipos.ligaId, ligaId)));
  if (!j || (!esLiga && j.equipoId !== equipoId)) return { error: "El jugador no es de tu equipo" };
  if (!j.activo || !j.aprobado) return { error: "Solo se pueden publicar jugadores activos y aprobados" };
  const datos = leerPublicacion(formData);
  if ("error" in datos) return datos;

  const publicado = await db.transaction(async (tx) => {
    // Una publicación vieja (el jugador cambió de equipo por fuera del draft) ya no cuenta
    await tx.delete(t.transferibles).where(and(
      eq(t.transferibles.jugadorId, j.id), eq(t.transferibles.estado, "disponible"), ne(t.transferibles.equipoId, j.equipoId)));
    return tx.insert(t.transferibles).values({ ligaId, jugadorId: j.id, equipoId: j.equipoId, ...datos })
      .onConflictDoNothing().returning({ id: t.transferibles.id });
  });
  if (!publicado.length) return { error: "Este jugador ya está en el draft" };
  await emitirNotificacion({
    ligaId, paraEquipoId: esLiga ? j.equipoId : null, tipo: "draft_jugador",
    titulo: `${nombreCompleto(j)} está en el draft`,
    detalle: esLiga ? "La liga publicó a tu jugador como transferible" : `Lo publicó ${j.equipo}`, url: URL_DRAFT,
  });
  await emitirAEquipos({
    ligaId, tipo: "draft_jugador", titulo: `${nombreCompleto(j)} está en el draft`,
    detalle: `De ${j.equipo}, busca jugar de ${datos.posicion.toLowerCase()}`, url: URL_DRAFT,
  }, [j.equipoId, ...sinAviso]);
  return publicado[0];
}

/** Pone a un jugador en el draft: su equipo (los suyos) o la liga (cualquiera). */
export async function publicarJugador(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireDraft();
  if (!ctx.permitido) return { error: "Sin permiso para usar el draft" };
  if (!(await draftAbierto(ctx.ligaId))) return { error: CERRADO };
  const r = await publicar(ctx, formData);
  if ("error" in r) return r;
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** Corrige una publicación (todo menos el jugador y su equipo) mientras siga disponible. */
export async function editarPublicacion(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId, esLiga, equipoId, permitido } = await requireDraft();
  const id = idSchema.safeParse(formData.get("id"));
  if (!permitido || !id.success) return { error: "Sin permiso" };
  const tr = await cargar(ligaId, id.data);
  if (!tr || (!esLiga && tr.equipoId !== equipoId)) return { error: "El jugador no es de tu equipo" };
  const datos = leerPublicacion(formData);
  if ("error" in datos) return datos;
  const hecho = await db.update(t.transferibles).set(datos)
    .where(and(eq(t.transferibles.id, tr.id), eq(t.transferibles.estado, "disponible"))).returning({ id: t.transferibles.id });
  if (!hecho.length) return { error: "Este jugador ya fue fichado" };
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
  const fichaje = {
    ligaId, tipo: "draft_decision" as const, titulo: `${nombre} fichó con ${destino.nombre}`,
    detalle: `Antes jugaba en ${await nombreEquipo(tr.equipoId)}`, url: URL_DRAFT,
  };
  // A quien lo registró no se le avisa: si fue el capitán, se entera la liga
  if (!esLiga) await emitirNotificacion(fichaje);
  await emitirAEquipos(fichaje, esLiga ? [destino.id] : [destino.id, tr.equipoId]);
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** Posición y nota de una solicitud abierta. */
function leerBusqueda(formData: FormData): { error: string } | { posicion: string; nota: string } {
  const posicion = POSICIONES.find((p) => p === formData.get("posicion"));
  if (!posicion) return { error: "Elige qué posición busca tu equipo" };
  return { posicion, nota: String(formData.get("nota") ?? "").trim().slice(0, 300) };
}
const YA_ABIERTA = (posicion: string) => `El equipo ya tiene una solicitud abierta de ${posicion}. Edítala o quítala`;

/** El capitán publica qué posición busca su equipo ("Solicito portero"). */
export async function publicarBusqueda(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId, equipoId } = await requireDraft();
  if (!equipoId) return { error: "Las solicitudes las publica el capitán de cada equipo" };
  const datos = leerBusqueda(formData);
  if ("error" in datos) return datos;
  if (!(await draftAbierto(ligaId))) return { error: CERRADO };
  const nueva = await db.insert(t.draftBusquedas).values({ ligaId, equipoId, ...datos })
    .onConflictDoNothing().returning({ id: t.draftBusquedas.id });
  if (!nueva.length) return { error: YA_ABIERTA(datos.posicion) };
  const aviso = {
    ligaId, tipo: "draft_busqueda" as const,
    titulo: `${await nombreEquipo(equipoId)} solicita ${datos.posicion.toLowerCase()}`, detalle: datos.nota, url: URL_DRAFT,
  };
  await emitirNotificacion(aviso);
  await emitirAEquipos(aviso, [equipoId]);
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** Solicitud abierta que este usuario puede cambiar: la de su equipo, o cualquiera si es la liga. */
async function cargarBusqueda(formData: FormData) {
  const { ligaId, esLiga, equipoId, permitido } = await requireDraft();
  const id = idSchema.safeParse(formData.get("id"));
  if (!permitido || !id.success) return null;
  const b = await db.query.draftBusquedas.findFirst({
    where: (x, { and: andOp, eq: eqOp }) => andOp(eqOp(x.id, id.data), eqOp(x.ligaId, ligaId)),
  });
  return b && (esLiga || b.equipoId === equipoId) ? b : null;
}

export async function editarBusqueda(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const b = await cargarBusqueda(formData);
  if (!b) return { error: "La solicitud ya no existe" };
  const datos = leerBusqueda(formData);
  if ("error" in datos) return datos;
  const otra = await db.query.draftBusquedas.findFirst({
    where: (x, { and: andOp, eq: eqOp, ne: neOp }) => andOp(eqOp(x.equipoId, b.equipoId), eqOp(x.posicion, datos.posicion), neOp(x.id, b.id)),
    columns: { id: true },
  });
  if (otra) return { error: YA_ABIERTA(datos.posicion) };
  await db.update(t.draftBusquedas).set(datos).where(eq(t.draftBusquedas.id, b.id));
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function quitarBusqueda(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const b = await cargarBusqueda(formData);
  if (!b) return { error: "La solicitud ya no existe" };
  await db.delete(t.draftBusquedas).where(eq(t.draftBusquedas.id, b.id));
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/**
 * Sugiere un jugador para una solicitud abierta: un capitán a los suyos, o la
 * liga a cualquiera. Si no está en el draft, se publica; el equipo que busca
 * lo solicita y sigue el proceso normal.
 */
export async function sugerirJugador(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireDraft();
  const { ligaId, esLiga, equipoId } = ctx;
  const id = idSchema.safeParse(formData.get("id"));
  if (!ctx.permitido || !id.success) return { error: "Sin permiso" };
  if (!(await draftAbierto(ligaId))) return { error: CERRADO };
  const b = await db.query.draftBusquedas.findFirst({
    where: (x, { and: andOp, eq: eqOp }) => andOp(eqOp(x.id, id.data), eqOp(x.ligaId, ligaId)),
  });
  if (!b) return { error: "La solicitud ya no existe" };
  if (b.equipoId === equipoId) return { error: "Es la solicitud de tu propio equipo" };

  const yaPublicado = idSchema.safeParse(formData.get("transferibleId"));
  let trId: string;
  if (yaPublicado.success) {
    trId = yaPublicado.data;
  } else {
    // El jugador no puede ser del mismo equipo que lo busca
    const jugadorId = idSchema.safeParse(formData.get("jugadorId"));
    const j = jugadorId.success && await db.query.jugadores.findFirst({ where: (x, { eq: eqOp }) => eqOp(x.id, jugadorId.data), columns: { equipoId: true } });
    if (j && j.equipoId === b.equipoId) return { error: "Este jugador ya es del equipo que lo busca" };
    const r = await publicar(ctx, formData, [b.equipoId]);
    if ("error" in r) return r;
    trId = r.id;
  }
  const tr = await cargar(ligaId, trId);
  if (!tr || tr.estado !== "disponible" || !tr.activo || tr.equipoActual !== tr.equipoId) return { error: "Este jugador ya no está disponible" };
  if (!esLiga && tr.equipoId !== equipoId) return { error: "El jugador no es de tu equipo" };
  if (tr.equipoId === b.equipoId) return { error: "Este jugador ya es del equipo que lo busca" };

  const nueva = await db.insert(t.draftSugerencias).values({ busquedaId: b.id, transferibleId: tr.id })
    .onConflictDoNothing().returning({ id: t.draftSugerencias.id });
  if (!nueva.length) return { error: "Este jugador ya está sugerido en esta solicitud" };
  await emitirNotificacion({
    ligaId, paraEquipoId: b.equipoId, tipo: "draft_sugerencia",
    titulo: `${esLiga ? "La liga" : await nombreEquipo(tr.equipoId)} te sugiere a ${nombreCompleto(tr)}`,
    detalle: `Para tu solicitud de ${b.posicion.toLowerCase()}. Si te interesa, solicítalo en el Draft`, url: URL_DRAFT,
  });
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** Quita una sugerencia (quien la hizo, quien busca o la liga); el jugador sigue en el draft. */
export async function quitarSugerencia(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ligaId, esLiga, equipoId, permitido } = await requireDraft();
  const id = idSchema.safeParse(formData.get("id"));
  if (!permitido || !id.success) return { error: "Sin permiso" };
  const [s] = await db.select({ id: t.draftSugerencias.id, busca: t.draftBusquedas.equipoId, de: t.transferibles.equipoId })
    .from(t.draftSugerencias)
    .innerJoin(t.draftBusquedas, eq(t.draftSugerencias.busquedaId, t.draftBusquedas.id))
    .innerJoin(t.transferibles, eq(t.draftSugerencias.transferibleId, t.transferibles.id))
    .where(and(eq(t.draftSugerencias.id, id.data), eq(t.draftBusquedas.ligaId, ligaId)));
  if (!s || (!esLiga && s.busca !== equipoId && s.de !== equipoId)) return { error: "La sugerencia ya no existe" };
  await db.delete(t.draftSugerencias).where(eq(t.draftSugerencias.id, s.id));
  revalidatePath("/admin", "layout");
  return { ok: true };
}
