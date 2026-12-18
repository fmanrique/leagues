import { ImageResponse } from "next/og";
import { db } from "@/db";
import { getSessionUser, ligaIdOpcional } from "@/lib/auth";
import { fontOg, imagenParaSatori, absolutaDesde } from "@/lib/imagen-og";
import { nombreCompleto } from "@/lib/format";
import { pdfDePaginas, respuestaPdf } from "@/lib/pdf";

/**
 * Credenciales de los jugadores de un equipo en PDF (hojas carta). Cada
 * credencial mide 85.6 × 54 mm (tamaño tarjeta, CR80) y se imprime con su
 * frente y su reverso lado a lado, para recortar, doblar y enmicar; caben 4
 * por hoja. Con ?jugador=<id> sale solo la de ese jugador.
 *
 * Frente: liga, foto, nombre, número, equipo y posición.
 * Reverso: la imagen de credenciales de la liga (Personalización); si no hay,
 * la de vista previa de links o la del rol de juegos. Con el logo de DE-SPORTS abajo.
 *
 * Acceso: la liga y el capitán del equipo.
 */

// Hoja carta a 250 dpi
const W = 2125;
const H = 2750;
// Credencial CR80 a 250 dpi
const CW = 843;
const CH = 531;
const POR_HOJA = 4;
const GAP = 70;

export async function GET(req: Request, { params }: { params: Promise<{ equipoId: string }> }) {
  const { equipoId } = await params;
  const uuid = /^[0-9a-f-]{36}$/i;
  if (!uuid.test(equipoId)) return new Response("No encontrado", { status: 404 });
  const user = await getSessionUser();
  if (!user) return new Response("Inicia sesión", { status: 401 });

  const equipo = await db.query.equipos.findFirst({
    where: (e, { eq }) => eq(e.id, equipoId),
    columns: { id: true, nombre: true, logoUrl: true, colorLocal: true, rama: true, ligaId: true },
    with: { liga: { columns: { nombre: true, slug: true, logoUrl: true, fondoOgUrl: true, fondoRolUrl: true, fondoCredencialUrl: true, colorPrimario: true, colorSecundario: true, colorAcento: true } } },
  });
  if (!equipo) return new Response("No encontrado", { status: 404 });
  const permitido =
    user.rol === "superadmin" || user.rol === "admin_liga"
      ? (await ligaIdOpcional(user)) === equipo.ligaId
      : user.rol === "admin_equipo" && user.equipoId === equipo.id;
  if (!permitido) return new Response("Sin permiso", { status: 403 });

  const url = new URL(req.url);
  const soloJugador = url.searchParams.get("jugador");
  if (soloJugador && !uuid.test(soloJugador)) return new Response("No encontrado", { status: 404 });
  const jugadores = (await db.query.jugadores.findMany({
    where: (j, { and, eq }) => and(eq(j.equipoId, equipo.id), eq(j.activo, true), eq(j.aprobado, true),
      ...(soloJugador ? [eq(j.id, soloJugador)] : [])),
    columns: { id: true, nombre: true, apellidoPaterno: true, apellidoMaterno: true, numero: true, posicion: true,
      fotoUrl: true },
  })).sort((a, b) => (a.numero ?? 999) - (b.numero ?? 999) || a.nombre.localeCompare(b.nombre, "es"));
  if (!jugadores.length) return new Response("Sin jugadores activos y aprobados", { status: 404 });

  const liga = equipo.liga;
  const absoluta = absolutaDesde(url.origin);
  const logoDesports = `${url.origin}/brand/logo-blanco.png`;
  const [logoLiga, fondo, logoEquipo, fotos] = await Promise.all([
    imagenParaSatori(absoluta(liga.logoUrl), 520),
    // Reverso: la imagen que la liga subió para credenciales; si no hay, el
    // fondo horizontal (vista previa de links) y, al final, el del rol de juegos
    imagenParaSatori(absoluta(liga.fondoCredencialUrl), 1200)
      .then((f) => f ?? imagenParaSatori(absoluta(liga.fondoOgUrl), 1200))
      .then((f) => f ?? imagenParaSatori(absoluta(liga.fondoRolUrl), 1200)),
    imagenParaSatori(absoluta(equipo.logoUrl), 160),
    Promise.all(jugadores.map((j) => imagenParaSatori(absoluta(j.fotoUrl), 400))),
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

  const tinta = "#1a1f2b";
  const gris = "#6b7280";
  const anio = new Date().getFullYear();
  const RAMA: Record<string, string> = { varonil: "Varonil", femenil: "Femenil", mixto: "Mixto" };
  const iniciales = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
  const corte = "2px dashed #9aa1ad";

  const Encabezado = ({ subtitulo }: { subtitulo: string }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 16, height: 104, padding: "0 26px", backgroundColor: liga.colorPrimario }}>
      {logoLiga && <img src={logoLiga} width={72} height={72} style={{ objectFit: "contain", borderRadius: 10, backgroundColor: "#ffffff" }} />}
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, minWidth: 0 }}>
        <span style={{ fontFamily: "MontserratBoldItalic", fontSize: 30, color: "#ffffff", overflow: "hidden", whiteSpace: "nowrap", lineHeight: 1.1 }}>{liga.nombre}</span>
        <span style={{ fontSize: 19, color: "#ffffffD9", letterSpacing: 3, marginTop: 4 }}>{subtitulo}</span>
      </div>
    </div>
  );

  const Frente = ({ i }: { i: number }) => {
    const j = jugadores[i];
    const nombre = nombreCompleto(j);
    return (
      <div style={{ width: CW, height: CH, display: "flex", flexDirection: "column", backgroundColor: "#ffffff", border: corte, overflow: "hidden" }}>
        <Encabezado subtitulo="CREDENCIAL DE JUGADOR" />
        <div style={{ display: "flex", flexGrow: 1, padding: "24px 26px 0", gap: 26 }}>
          {fotos[i] ? (
            <img src={fotos[i]!} width={220} height={270} style={{ objectFit: "cover", borderRadius: 14, border: `4px solid ${liga.colorPrimario}` }} />
          ) : (
            <div style={{ width: 220, height: 270, borderRadius: 14, backgroundColor: equipo.colorLocal || liga.colorPrimario, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <span style={{ fontFamily: "MontserratBlackItalic", fontSize: 80, color: "#ffffff" }}>{iniciales(nombre)}</span>
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, minWidth: 0 }}>
            <span style={{ fontFamily: "MontserratBlackItalic", fontSize: 38, color: tinta, lineHeight: 1.1, maxHeight: 128, overflow: "hidden" }}>{nombre}</span>
            {j.numero != null && (
              <span style={{ fontFamily: "MontserratBlackItalic", fontSize: 74, color: liga.colorPrimario, lineHeight: 1, marginTop: 8 }}>#{j.numero}</span>
            )}
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 14 }}>
              {logoEquipo && <img src={logoEquipo} width={44} height={44} style={{ objectFit: "contain", borderRadius: 44 }} />}
              <span style={{ fontFamily: "MontserratSemi", fontSize: 27, color: tinta, overflow: "hidden", whiteSpace: "nowrap", flexGrow: 1, flexBasis: 0 }}>{equipo.nombre}</span>
            </div>
            <span style={{ fontSize: 22, color: gris, marginTop: 8 }}>
              {[j.posicion ? j.posicion[0].toUpperCase() + j.posicion.slice(1) : "", RAMA[equipo.rama] ?? ""].filter(Boolean).join(" · ")}
            </span>
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", height: 46, padding: "0 26px", backgroundColor: liga.colorAcento }}>
          <span style={{ fontFamily: "MontserratSemi", fontSize: 20, color: tinta, letterSpacing: 2 }}>TEMPORADA {anio}</span>
          <span style={{ fontFamily: "MontserratSemi", fontSize: 18, color: tinta }}>FOLIO {j.id.slice(0, 8).toUpperCase()}</span>
        </div>
      </div>
    );
  };

  // Reverso: igual para todos los jugadores; la imagen de la liga sola y abajo el logo de DE-SPORTS
  const Reverso = () => (
    <div style={{ width: CW, height: CH, display: "flex", position: "relative", backgroundColor: liga.colorSecundario, border: corte, overflow: "hidden" }}>
      {fondo ? (
        <img src={fondo} width={CW} height={CH} style={{ position: "absolute", top: 0, left: 0, width: CW, height: CH, objectFit: "cover" }} />
      ) : (
        <div style={{ position: "absolute", top: 0, left: 0, width: CW, height: CH, display: "flex" }}>
          <div style={{ position: "absolute", right: -120, top: -120, width: 380, height: 380, borderRadius: 380, backgroundColor: liga.colorPrimario, opacity: 0.55 }} />
          <div style={{ position: "absolute", left: -100, bottom: -140, width: 340, height: 340, borderRadius: 340, backgroundColor: liga.colorAcento, opacity: 0.3 }} />
        </div>
      )}
      {/* Sombra solo abajo, para que se lea el logo de DE-SPORTS sin tapar la imagen */}
      <div style={{ position: "absolute", left: 0, bottom: 0, width: CW, height: 150, display: "flex",
        background: `linear-gradient(180deg, ${liga.colorSecundario}00 0%, ${liga.colorSecundario}CC 100%)` }} />
      <div style={{ position: "absolute", left: 0, bottom: 26, width: CW, display: "flex", justifyContent: "center" }}>
        <img src={logoDesports} width={190} height={40} />
      </div>
    </div>
  );

  const hojas = Math.ceil(jugadores.length / POR_HOJA);
  const pngs: ArrayBuffer[] = [];
  for (let h = 0; h < hojas; h++) {
    const indices = jugadores.map((_, i) => i).slice(h * POR_HOJA, (h + 1) * POR_HOJA);
    const imagen = new ImageResponse(
      (
        <div style={{ width: W, height: H, display: "flex", flexDirection: "column", alignItems: "center", backgroundColor: "#ffffff", padding: "110px 0 0", fontFamily: "MontserratRegular" }}>
          <div style={{ display: "flex", justifyContent: "space-between", width: CW * 2, fontSize: 24, color: gris, marginBottom: 30 }}>
            <span>{equipo.nombre} · Credenciales {anio}</span>
            <span>Frente | Reverso — recorta por la línea punteada y dobla al centro{hojas > 1 ? ` · Hoja ${h + 1} de ${hojas}` : ""}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: GAP }}>
            {indices.map((i) => (
              <div key={i} style={{ display: "flex" }}>
                <Frente i={i} />
                <Reverso />
              </div>
            ))}
          </div>
        </div>
      ),
      { width: W, height: H, fonts },
    );
    pngs.push(await imagen.arrayBuffer());
  }

  const bytes = await pdfDePaginas(pngs, { titulo: `Credenciales · ${equipo.nombre}` });
  const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
  const sufijo = soloJugador ? `-${slug(nombreCompleto(jugadores[0]))}` : "";
  return respuestaPdf(bytes, `credenciales-${slug(equipo.nombre)}${sufijo}`);
}
