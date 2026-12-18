import { ImageResponse } from "next/og";
import { and, eq, inArray } from "drizzle-orm";
import { db, tables as t } from "@/db";
import { getSessionUser, ligaIdOpcional } from "@/lib/auth";
import { torneosConPlantilla } from "@/lib/plantilla-torneo";
import { fontOg, imagenParaSatori, absolutaDesde } from "@/lib/imagen-og";
import { fmtFechaLarga, nombreCompleto } from "@/lib/format";
import { pdfDePaginas, respuestaPdf } from "@/lib/pdf";
import { marcadorPenales, nombreRonda } from "@/lib/eliminatoria";

/**
 * Cédula arbitral en PDF (hoja carta) de un partido: datos del partido, los
 * jugadores registrados de ambos equipos con espacio para goles, tarjetas y
 * firma, marcador, observaciones y firmas. Si la ficha ya se capturó, sale
 * llena con el marcador, goles y tarjetas.
 *
 * Acceso: la liga, el árbitro asignado y los capitanes de los dos equipos.
 */

// Hoja carta a 200 dpi
const W = 1700;
const H = 2200;
const M = 90; // margen
// Renglones en blanco por equipo (refuerzos o altas de último momento)
const EN_BLANCO = 2;
const MIN_FILAS = 16;
// Tope de renglones por equipo en una hoja; con más, la lista sigue en otra hoja
const MAX_FILAS = 40;

interface Fila { numero: number | null; nombre: string; goles: number; amarillas: number; rojas: number }

export async function GET(req: Request, { params }: { params: Promise<{ partidoId: string }> }) {
  const { partidoId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(partidoId)) return new Response("No encontrado", { status: 404 });
  const user = await getSessionUser();
  if (!user) return new Response("Inicia sesión", { status: 401 });

  const p = await db.query.partidos.findFirst({
    where: (x, { eq: eqOp }) => eqOp(x.id, partidoId),
    with: {
      torneo: { columns: { id: true, nombre: true, ligaId: true } },
      cancha: { columns: { nombre: true } },
      arbitro: { columns: { nombre: true, apellido: true } },
      equipoLocal: { columns: { id: true, nombre: true, logoUrl: true, colorLocal: true } },
      equipoVisitante: { columns: { id: true, nombre: true, logoUrl: true, colorLocal: true } },
      goles: { columns: { jugadorId: true, equipoId: true } },
      tarjetas: { columns: { jugadorId: true, equipoId: true, tipo: true } },
    },
  });
  if (!p) return new Response("No encontrado", { status: 404 });

  // Permisos
  const permitido =
    user.rol === "superadmin" || user.rol === "admin_liga"
      ? (await ligaIdOpcional(user)) === p.torneo.ligaId
      : user.rol === "arbitro"
        ? !!user.arbitroId && user.arbitroId === p.arbitroId
        : !!user.equipoId && (user.equipoId === p.equipoLocalId || user.equipoId === p.equipoVisitanteId);
  if (!permitido) return new Response("Sin permiso", { status: 403 });

  const liga = await db.query.ligas.findFirst({
    where: (l, { eq: eqOp }) => eqOp(l.id, p.torneo.ligaId),
    columns: { nombre: true, logoUrl: true, colorPrimario: true, colorSecundario: true },
  });
  if (!liga) return new Response("No encontrado", { status: 404 });

  // Jugadores registrados: plantilla guardada si el torneo ya se cerró alguna
  // vez; si no, los activos y aprobados de cada equipo
  const equipoIds = [p.equipoLocalId, p.equipoVisitanteId];
  const conPlantilla = (await torneosConPlantilla([p.torneoId])).has(p.torneoId);
  const cols = { id: t.jugadores.id, nombre: t.jugadores.nombre, apellidoPaterno: t.jugadores.apellidoPaterno,
    apellidoMaterno: t.jugadores.apellidoMaterno, numero: t.jugadores.numero };
  const registrados = conPlantilla
    ? await db.select({ ...cols, equipoId: t.torneoJugadores.equipoId }).from(t.torneoJugadores)
        .innerJoin(t.jugadores, eq(t.torneoJugadores.jugadorId, t.jugadores.id))
        .where(and(eq(t.torneoJugadores.torneoId, p.torneoId), inArray(t.torneoJugadores.equipoId, equipoIds)))
    : await db.select({ ...cols, equipoId: t.jugadores.equipoId }).from(t.jugadores)
        .where(and(inArray(t.jugadores.equipoId, equipoIds), eq(t.jugadores.activo, true), eq(t.jugadores.aprobado, true)));
  // Quien ya tiene goles o tarjetas en el partido y no está en la lista (baja, cambio de equipo)
  const listados = new Set(registrados.map((j) => `${j.equipoId}|${j.id}`));
  const faltan = [...p.goles, ...p.tarjetas].filter((e) => !listados.has(`${e.equipoId}|${e.jugadorId}`));
  if (faltan.length) {
    const extra = await db.select(cols).from(t.jugadores)
      .where(inArray(t.jugadores.id, [...new Set(faltan.map((f) => f.jugadorId))]));
    for (const f of faltan) {
      const j = extra.find((x) => x.id === f.jugadorId);
      if (j && !listados.has(`${f.equipoId}|${j.id}`)) {
        registrados.push({ ...j, equipoId: f.equipoId });
        listados.add(`${f.equipoId}|${j.id}`);
      }
    }
  }

  const filasDe = (equipoId: string): Fila[] =>
    registrados
      .filter((j) => j.equipoId === equipoId)
      .map((j) => ({
        numero: j.numero,
        nombre: nombreCompleto(j),
        goles: p.goles.filter((g) => g.jugadorId === j.id && g.equipoId === equipoId).length,
        amarillas: p.tarjetas.filter((c) => c.jugadorId === j.id && c.equipoId === equipoId && c.tipo !== "roja").length,
        rojas: p.tarjetas.filter((c) => c.jugadorId === j.id && c.equipoId === equipoId && c.tipo === "roja").length,
      }))
      .sort((a, b) => (a.numero ?? 999) - (b.numero ?? 999) || a.nombre.localeCompare(b.nombre, "es"));
  const local = filasDe(p.equipoLocalId);
  const visitante = filasDe(p.equipoVisitanteId);

  const capturada = p.estado === "finalizado" && p.golesLocal != null && p.golesVisitante != null;
  const url = new URL(req.url);
  const absoluta = absolutaDesde(url.origin);
  const logoDesports = `${url.origin}/brand/logo-azul.png`;
  const [logoLiga, logoLocal, logoVisitante] = await Promise.all([
    imagenParaSatori(absoluta(liga.logoUrl), 300),
    imagenParaSatori(absoluta(p.equipoLocal.logoUrl), 160),
    imagenParaSatori(absoluta(p.equipoVisitante.logoUrl), 160),
  ]);
  const [m800i, m700i, m600, m400] = await Promise.all([
    fontOg("montserrat-800-italic.ttf"),
    fontOg("montserrat-700-italic.ttf"),
    fontOg("montserrat-600.ttf"),
    fontOg("montserrat-400.ttf"),
  ]);
  const fonts = [
    { name: "MontserratBlackItalic", data: m800i, weight: 800 as const, style: "italic" as const },
    { name: "MontserratBoldItalic", data: m700i, weight: 700 as const, style: "italic" as const },
    { name: "MontserratSemi", data: m600, weight: 600 as const },
    { name: "MontserratRegular", data: m400, weight: 400 as const },
  ];

  // Hojas: se reparten los renglones de cada equipo de MAX_FILAS en MAX_FILAS
  // Mínimo de renglones para que la hoja se llene (y quepan refuerzos a mano)
  const totalFilas = Math.max(MIN_FILAS, Math.max(local.length, visitante.length) + EN_BLANCO);
  const hojas = Math.max(1, Math.ceil(totalFilas / MAX_FILAS));
  const porHoja = Math.ceil(totalFilas / hojas);

  const tinta = "#1a1f2b";
  const gris = "#6b7280";
  const linea = "#c7ccd6";
  const primario = liga.colorPrimario;

  const Dato = ({ label, valor, ancho }: { label: string; valor: string; ancho?: number }) => (
    // Satori truena con valores undefined en style: ancho fijo o flexible
    <div style={{ display: "flex", flexDirection: "column", minWidth: 0, ...(ancho ? { width: ancho, flexShrink: 0 } : { flexGrow: 1, flexBasis: 0 }) }}>
      <span style={{ fontSize: 20, color: gris, letterSpacing: 2 }}>{label}</span>
      <span style={{ fontFamily: "MontserratSemi", fontSize: 30, color: tinta, marginTop: 4, borderBottom: `2px solid ${linea}`,
        paddingBottom: 6, minHeight: 46, overflow: "hidden", whiteSpace: "nowrap" }}>{valor}</span>
    </div>
  );

  const Escudo = ({ logo, nombre, color }: { logo: string | null; nombre: string; color: string }) =>
    logo ? (
      <img src={logo} width={64} height={64} style={{ borderRadius: 64, objectFit: "contain", border: `2px solid ${linea}` }} />
    ) : (
      <div style={{ width: 64, height: 64, borderRadius: 64, backgroundColor: color || primario, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontFamily: "MontserratBlackItalic", fontSize: 26, color: "#ffffff" }}>
          {nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase()}
        </span>
      </div>
    );

  const Tabla = ({ titulo, logo, color, filas, desde, alto }: {
    titulo: string; logo: string | null; color: string; filas: Fila[]; desde: number; alto: number;
  }) => {
    const renglones: (Fila | null)[] = filas.slice(desde, desde + porHoja);
    while (renglones.length < porHoja) renglones.push(null);
    const fila = Math.min(54, Math.floor(alto / porHoja));
    const letra = Math.min(28, Math.round(fila * 0.55));
    const celda = (ancho: number, extra: Record<string, unknown> = {}) => ({
      width: ancho, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
      borderLeft: `1.5px solid ${linea}`, height: "100%", ...extra,
    });
    return (
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, paddingBottom: 14 }}>
          <Escudo logo={logo} nombre={titulo} color={color} />
          <span style={{ fontFamily: "MontserratBoldItalic", fontSize: 34, color: tinta, overflow: "hidden", whiteSpace: "nowrap", flexGrow: 1, flexBasis: 0 }}>{titulo}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", border: `2px solid ${tinta}`, borderRadius: 8 }}>
          <div style={{ display: "flex", alignItems: "center", height: 44, backgroundColor: primario, color: "#ffffff", fontFamily: "MontserratSemi", fontSize: 20, letterSpacing: 1 }}>
            <span style={{ width: 62, display: "flex", justifyContent: "center" }}>#</span>
            <span style={{ flexGrow: 1, flexBasis: 0, paddingLeft: 12, borderLeft: "1.5px solid #ffffff55", height: "100%", display: "flex", alignItems: "center" }}>JUGADOR</span>
            <span style={celda(64, { borderLeft: "1.5px solid #ffffff55" })}>G</span>
            <span style={celda(54, { borderLeft: "1.5px solid #ffffff55" })}>TA</span>
            <span style={celda(54, { borderLeft: "1.5px solid #ffffff55" })}>TR</span>
            <span style={celda(170, { borderLeft: "1.5px solid #ffffff55" })}>FIRMA</span>
          </div>
          {renglones.map((r, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", height: fila, borderTop: `1.5px solid ${linea}`, fontSize: letra, color: tinta,
              backgroundColor: i % 2 ? "#f4f5f8" : "#ffffff" }}>
              <span style={{ width: 62, display: "flex", justifyContent: "center", fontFamily: "MontserratSemi" }}>{r?.numero ?? ""}</span>
              <span style={{ flexGrow: 1, flexBasis: 0, minWidth: 0, paddingLeft: 12, borderLeft: `1.5px solid ${linea}`, height: "100%",
                display: "flex", alignItems: "center", overflow: "hidden", whiteSpace: "nowrap" }}>{r?.nombre ?? ""}</span>
              <span style={celda(64, { fontFamily: "MontserratSemi" })}>{r?.goles || ""}</span>
              <span style={celda(54, { fontFamily: "MontserratSemi" })}>{r?.amarillas || ""}</span>
              <span style={celda(54, { fontFamily: "MontserratSemi" })}>{r?.rojas || ""}</span>
              <span style={celda(170)} />
            </div>
          ))}
        </div>
      </div>
    );
  };

  const Firma = ({ label }: { label: string }) => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flexGrow: 1, flexBasis: 0 }}>
      <div style={{ display: "flex", width: "100%", borderBottom: `2px solid ${tinta}`, height: 90 }} />
      <span style={{ fontSize: 20, color: gris, marginTop: 8, letterSpacing: 2 }}>{label}</span>
    </div>
  );

  const fecha = fmtFechaLarga(p.fecha);
  const arbitro = p.arbitro ? `${p.arbitro.nombre} ${p.arbitro.apellido}`.trim() : "";
  const pngs: ArrayBuffer[] = [];
  for (let h = 0; h < hojas; h++) {
    const ultima = h === hojas - 1;
    // Espacio para las tablas: lo que queda tras encabezado, marcador y pie
    const altoTablas = H - 2 * M - 300 - (h === 0 ? 170 : 0) - (ultima ? 420 : 40) - 108;
    const imagen = new ImageResponse(
      (
        <div style={{ width: W, height: H, display: "flex", flexDirection: "column", backgroundColor: "#ffffff", padding: M, fontFamily: "MontserratRegular", color: tinta }}>
          {/* Encabezado */}
          <div style={{ display: "flex", alignItems: "center", gap: 28, borderBottom: `6px solid ${primario}`, paddingBottom: 22 }}>
            {logoLiga && <img src={logoLiga} width={110} height={110} style={{ objectFit: "contain" }} />}
            <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, minWidth: 0 }}>
              <span style={{ fontFamily: "MontserratBoldItalic", fontSize: 34, overflow: "hidden", whiteSpace: "nowrap" }}>{liga.nombre}</span>
              <span style={{ fontFamily: "MontserratBlackItalic", fontSize: 62, color: primario, lineHeight: 1.05 }}>CÉDULA ARBITRAL</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 10 }}>
              <img src={logoDesports} width={300} height={62} />
              {hojas > 1 && <span style={{ fontFamily: "MontserratSemi", fontSize: 24, color: gris }}>Hoja {h + 1} de {hojas}</span>}
            </div>
          </div>
          <div style={{ display: "flex", gap: 28, marginTop: 26 }}>
            <Dato label="TORNEO" valor={p.torneo.nombre} />
            <Dato label={p.ronda ? "RONDA" : "JORNADA"} valor={p.ronda ? nombreRonda(p.ronda) : `${p.jornada}${p.grupo ? ` · Grupo ${p.grupo}` : ""}`} ancho={p.ronda ? 330 : 230} />
          </div>
          <div style={{ display: "flex", gap: 28, marginTop: 18 }}>
            <Dato label="FECHA" valor={fecha} />
            <Dato label="HORA" valor={p.hora} ancho={150} />
            <Dato label="CANCHA" valor={p.cancha?.nombre ?? ""} ancho={300} />
            <Dato label="ÁRBITRO" valor={arbitro} ancho={420} />
          </div>

          {/* Marcador (solo en la primera hoja) */}
          {h === 0 && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 30, marginTop: 34, height: 136 }}>
              <span style={{ fontFamily: "MontserratBoldItalic", fontSize: 34, flexGrow: 1, flexBasis: 0, textAlign: "right", overflow: "hidden", whiteSpace: "nowrap", justifyContent: "flex-end", display: "flex" }}>{p.equipoLocal.nombre}</span>
              <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
                {[capturada ? String(p.golesLocal) : "", capturada ? String(p.golesVisitante) : ""].map((v, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 18 }}>
                    {i === 1 && <span style={{ fontFamily: "MontserratBlackItalic", fontSize: 44, color: gris }}>–</span>}
                    <div style={{ width: 120, height: 120, border: `3px solid ${tinta}`, borderRadius: 14, display: "flex", alignItems: "center", justifyContent: "center",
                      fontFamily: "MontserratBlackItalic", fontSize: 70, color: primario }}>{v}</div>
                  </div>
                ))}
              </div>
              <span style={{ fontFamily: "MontserratBoldItalic", fontSize: 34, flexGrow: 1, flexBasis: 0, overflow: "hidden", whiteSpace: "nowrap" }}>{p.equipoVisitante.nombre}</span>
            </div>
          )}

          {/* Jugadores */}
          <div style={{ display: "flex", gap: 36, marginTop: 34, flexGrow: 1 }}>
            <Tabla titulo={p.equipoLocal.nombre} logo={logoLocal} color={p.equipoLocal.colorLocal} filas={local} desde={h * porHoja} alto={altoTablas} />
            <Tabla titulo={p.equipoVisitante.nombre} logo={logoVisitante} color={p.equipoVisitante.colorLocal} filas={visitante} desde={h * porHoja} alto={altoTablas} />
          </div>

          {/* Observaciones y firmas (última hoja) */}
          {ultima && (
            <div style={{ display: "flex", flexDirection: "column", marginTop: 30 }}>
              <span style={{ fontSize: 20, color: gris, letterSpacing: 2 }}>OBSERVACIONES</span>
              <div style={{ display: "flex", border: `2px solid ${linea}`, borderRadius: 8, height: 150, marginTop: 8, padding: "12px 16px", fontSize: 24, color: tinta, overflow: "hidden" }}>
                {p.fichaObservaciones ?? ""}
              </div>
              <div style={{ display: "flex", gap: 60, marginTop: 20 }}>
                <Firma label="ÁRBITRO" />
                <Firma label="CAPITÁN LOCAL" />
                <Firma label="CAPITÁN VISITANTE" />
              </div>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14, fontSize: 18, color: gris }}>
            <span>{p.ronda ? `Penales: ${capturada ? marcadorPenales(p) ?? "no hubo" : "____ - ____ (si hay empate)"} · ` : ""}G = goles · TA = tarjeta amarilla · TR = tarjeta roja</span>
            <span>{liga.nombre}</span>
          </div>
        </div>
      ),
      { width: W, height: H, fonts },
    );
    pngs.push(await imagen.arrayBuffer());
  }

  const bytes = await pdfDePaginas(pngs, { titulo: `Cédula arbitral · ${p.equipoLocal.nombre} vs ${p.equipoVisitante.nombre}` });
  const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
  return respuestaPdf(bytes, `cedula-j${p.jornada}-${slug(p.equipoLocal.nombre)}-vs-${slug(p.equipoVisitante.nombre)}`);
}
