import { ImageResponse } from "next/og";
import { getLigaPublica, getTorneosPublicos } from "@/lib/public-data";
import { computeGoleadores } from "@/lib/stats";
import { fontOg, imagenUsable, imagenParaSatori, absolutaDesde, entregarImagen } from "@/lib/imagen-og";

/**
 * Imagen compartible del top 5 de goleo (1080×1350): el líder en grande con su
 * foto y los lugares 2 a 5 debajo, cada uno con su foto (o sus iniciales).
 */
const W = 1080;
const H = 1350;
const TOP = 5;

const iniciales = (nombre: string) =>
  nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase();

export async function GET(
  req: Request,
  { params }: { params: Promise<{ liga: string; torneoId: string }> }
) {
  const { liga: slug, torneoId } = await params;
  const liga = await getLigaPublica(slug);
  if (!liga) return new Response("Liga no encontrada", { status: 404 });
  const torneos = await getTorneosPublicos(liga.id);
  const torneo = torneos.find((t) => t.id === torneoId);
  if (!torneo) return new Response("Torneo no encontrado", { status: 404 });

  const top = await computeGoleadores(torneo.id, TOP);
  if (!top.length) return new Response("Sin goles registrados", { status: 404 });

  const url = new URL(req.url);
  const absoluta = absolutaDesde(url.origin);
  const [fondo, logoLiga, ...fotos] = await Promise.all([
    imagenUsable(absoluta(liga.fondoRolUrl)),
    imagenUsable(absoluta(liga.logoUrl)),
    ...top.map((g, i) => imagenParaSatori(absoluta(g.fotoUrl), i === 0 ? 560 : 200)),
  ]);
  const logosEquipo = await Promise.all(top.map((g) => imagenParaSatori(absoluta(g.equipoLogoUrl), 120)));
  const logoDesports = `${url.origin}/brand/logo-blanco.png`;

  const [m800i, m700i, m600, m400] = await Promise.all([
    fontOg("montserrat-800-italic.ttf"),
    fontOg("montserrat-700-italic.ttf"),
    fontOg("montserrat-600.ttf"),
    fontOg("montserrat-400.ttf"),
  ]);

  const Foto = ({ i, size, borde }: { i: number; size: number; borde: number }) => {
    const g = top[i];
    const marco = { width: size, height: size, borderRadius: size, border: `${borde}px solid ${i === 0 ? liga.colorAcento : "#ffffff40"}` };
    return fotos[i] ? (
      <img src={fotos[i]!} width={size} height={size} style={{ ...marco, objectFit: "cover", backgroundColor: "#ffffff20" }} />
    ) : (
      <div style={{ ...marco, display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: g.equipoColor || liga.colorPrimario }}>
        <span style={{ fontFamily: "MontserratBlackItalic", fontSize: Math.round(size * 0.36), color: "#ffffff" }}>{iniciales(g.nombre)}</span>
      </div>
    );
  };
  const Equipo = ({ i, size, fontSize }: { i: number; size: number; fontSize: number }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      {logosEquipo[i] && <img src={logosEquipo[i]!} width={size} height={size} style={{ borderRadius: size, objectFit: "contain", backgroundColor: "#ffffff" }} />}
      <span style={{ fontSize, color: "#ffffffB3", overflow: "hidden", whiteSpace: "nowrap" }}>{top[i].equipo}</span>
    </div>
  );
  const lider = top[0];

  const imagen = new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", flexDirection: "column", backgroundColor: liga.colorSecundario, fontFamily: "MontserratRegular", position: "relative" }}>
        {fondo ? (
          <img src={fondo} width={W} height={H} style={{ position: "absolute", top: 0, left: 0, width: W, height: H, objectFit: "cover" }} />
        ) : (
          <div style={{ position: "absolute", top: 0, left: 0, width: W, height: H, display: "flex" }}>
            <div style={{ position: "absolute", right: -140, top: -140, width: 480, height: 480, borderRadius: 480, backgroundColor: liga.colorPrimario, opacity: 0.5 }} />
            <div style={{ position: "absolute", left: -120, bottom: -160, width: 420, height: 420, borderRadius: 420, backgroundColor: liga.colorAcento, opacity: 0.25 }} />
          </div>
        )}
        <div style={{ position: "absolute", top: 0, left: 0, width: W, height: H, display: "flex",
          background: `linear-gradient(180deg, ${liga.colorSecundario}E6 0%, ${liga.colorSecundario}99 35%, ${liga.colorSecundario}E6 100%)` }} />

        <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, padding: "56px 64px 40px", position: "relative" }}>
          {/* Encabezado */}
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            {logoLiga && <img src={logoLiga} width={84} height={84} style={{ borderRadius: 16, objectFit: "contain" }} />}
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontFamily: "MontserratBoldItalic", fontSize: 32, color: "#ffffff", lineHeight: 1.1 }}>{liga.nombre}</span>
              <span style={{ fontSize: 22, color: "#ffffffB3", marginTop: 4 }}>{torneo.nombre}</span>
            </div>
          </div>
          <span style={{ fontFamily: "MontserratBlackItalic", fontSize: 76, color: liga.colorAcento, lineHeight: 1, marginTop: 34 }}>
            {top.length < TOP ? "GOLEADORES" : `TOP ${TOP} GOLEO`}
          </span>

          {/* Líder */}
          <div style={{ display: "flex", alignItems: "center", gap: 40, marginTop: 34, padding: "30px 36px",
            backgroundColor: "#ffffff1F", borderRadius: 28, borderLeft: `12px solid ${liga.colorAcento}` }}>
            <Foto i={0} size={280} borde={8} />
            <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, minWidth: 0 }}>
              <span style={{ fontSize: 22, letterSpacing: 4, color: liga.colorAcento, fontFamily: "MontserratSemi" }}>LÍDER DE GOLEO</span>
              <span style={{ fontFamily: "MontserratBlackItalic", fontSize: 46, color: "#ffffff", lineHeight: 1.08, marginTop: 10 }}>{lider.nombre}</span>
              <div style={{ display: "flex", marginTop: 12 }}><Equipo i={0} size={40} fontSize={26} /></div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 14, marginTop: 18 }}>
                <span style={{ fontFamily: "MontserratBlackItalic", fontSize: 110, color: liga.colorAcento, lineHeight: 1 }}>{lider.goles}</span>
                <span style={{ fontSize: 26, letterSpacing: 3, color: "#ffffffB3" }}>{lider.goles === 1 ? "GOL" : "GOLES"}</span>
              </div>
            </div>
          </div>

          {/* Lugares 2 a 5 */}
          <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 22, flexGrow: 1 }}>
            {top.slice(1).map((g, k) => {
              const i = k + 1;
              return (
                <div key={g.jugadorId} style={{ display: "flex", alignItems: "center", gap: 22, padding: "0 30px", flexGrow: 1, maxHeight: 150,
                  backgroundColor: "#ffffff14", borderRadius: 20, borderLeft: `10px solid ${liga.colorPrimario}` }}>
                  <span style={{ fontFamily: "MontserratBlackItalic", fontSize: 40, color: "#ffffff8C", width: 44 }}>{i + 1}</span>
                  <Foto i={i} size={84} borde={3} />
                  <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, minWidth: 0 }}>
                    <span style={{ fontFamily: "MontserratSemi", fontSize: 30, color: "#ffffff", overflow: "hidden", whiteSpace: "nowrap", lineHeight: 1.15 }}>{g.nombre}</span>
                    <div style={{ display: "flex", marginTop: 4 }}><Equipo i={i} size={26} fontSize={19} /></div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                    <span style={{ fontFamily: "MontserratBlackItalic", fontSize: 46, color: liga.colorAcento, lineHeight: 1 }}>{g.goles}</span>
                    <span style={{ fontSize: 14, color: "#ffffff99", letterSpacing: 2 }}>{g.goles === 1 ? "GOL" : "GOLES"}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 22 }}>
            <img src={logoDesports} width={214} height={45} />
          </div>
        </div>
      </div>
    ),
    {
      width: W, height: H,
      fonts: [
        { name: "MontserratBlackItalic", data: m800i, weight: 800, style: "italic" },
        { name: "MontserratBoldItalic", data: m700i, weight: 700, style: "italic" },
        { name: "MontserratSemi", data: m600, weight: 600 },
        { name: "MontserratRegular", data: m400, weight: 400 },
      ],
    }
  );
  return entregarImagen(imagen, req, `top-goleo-${slug}`);
}
