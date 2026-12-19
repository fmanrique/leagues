import { ImageResponse } from "next/og";
import { getLigaPublica, getTorneosPublicos } from "@/lib/public-data";
import { cargarLlaves } from "@/lib/eliminatoria-data";
import { columnas, esDirecta, podio, porDefinir, type Llave } from "@/lib/eliminatoria";
import { fontOg, imagenUsable, absolutaDesde, entregarImagen } from "@/lib/imagen-og";
import { fmtFechaCorta } from "@/lib/format";

const W = 1080;
const H = 1350;
const ANCHO = 976; // W menos márgenes

/**
 * Cuadro de la eliminatoria para compartir: media llave baja desde arriba y
 * la otra media sube desde abajo, con la final en el centro.
 */
export async function GET(req: Request, { params }: { params: Promise<{ liga: string; torneoId: string }> }) {
  const { liga: slug, torneoId } = await params;
  const liga = await getLigaPublica(slug);
  if (!liga) return new Response("Liga no encontrada", { status: 404 });
  const torneo = (await getTorneosPublicos(liga.id)).find((t) => t.id === torneoId);
  if (!torneo) return new Response("Torneo no encontrado", { status: 404 });
  const llaves = await cargarLlaves(torneo.id);
  if (!llaves.length) return new Response("Torneo sin eliminatoria", { status: 404 });

  const cols = columnas(llaves);
  const previas = cols.slice(0, -1).slice(-3); // sin la final; los dieciseisavos no caben legibles
  const final = llaves.find((l) => l.ronda === "final")!;
  const tercero = llaves.find((l) => l.ronda === "tercer_lugar");
  const { campeon } = podio(llaves);

  const url = new URL(req.url);
  const absoluta = absolutaDesde(url.origin);
  // Escudos: una sola revisión por equipo
  const equipos = new Map(llaves.flatMap((l) => [l.local, l.visitante]).filter((e) => e != null).map((e) => [e.id, e]));
  const [fondo, logoLiga, m800i, m700i, m600, m400, ...logos] = await Promise.all([
    imagenUsable(absoluta(liga.fondoRolUrl)), imagenUsable(absoluta(liga.logoUrl)),
    fontOg("montserrat-800-italic.ttf"), fontOg("montserrat-700-italic.ttf"), fontOg("montserrat-600.ttf"), fontOg("montserrat-400.ttf"),
    ...[...equipos.values()].map((e) => imagenUsable(absoluta(e.logoUrl))),
  ]);
  const logoDe = new Map([...equipos.keys()].map((id, i) => [id, logos[i]]));

  const acento = liga.colorAcento;
  const linea = "#ffffff59";
  // Con octavos hay 7 pisos: todo más compacto
  const chico = previas.length >= 3;
  const tarjeta = (l: Llave, ancho: number, grande = false) => {
    const fs = grande ? (chico ? 25 : 28) : ancho < 300 ? 18 : chico ? 21 : 25;
    const alto = grande ? (chico ? 46 : 58) : chico ? 35 : 48;
    const pen = l.penalesLocal != null && l.penalesVisitante != null;
    const fila = (lado: "local" | "visitante") => {
      const e = l[lado];
      const gano = l.ganador === lado;
      const logo = e ? logoDe.get(e.id) : null;
      const goles = lado === "local" ? l.golesLocal : l.golesVisitante;
      const color = !e ? "#ffffff80" : l.ganador && !gano ? "#ffffff8C" : "#ffffff";
      return (
        <div style={{ display: "flex", alignItems: "center", height: alto, padding: `0 ${chico && !grande ? 10 : 16}px`, gap: chico && !grande ? 8 : 12, backgroundColor: gano ? "#ffffff1f" : "#ffffff00" }}>
          {logo ? (
            <img src={logo} width={alto - 14} height={alto - 14} style={{ borderRadius: alto, objectFit: "contain" }} />
          ) : (
            <div style={{ width: alto - 18, height: alto - 18, borderRadius: alto, flexShrink: 0, display: "flex", backgroundColor: e ? e.color : "#ffffff1f", border: "2px solid #ffffff40" }} />
          )}
          <span style={{ flexGrow: 1, flexBasis: 0, minWidth: 0, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis", fontSize: e ? fs : Math.round(fs * 0.8), color, fontFamily: gano ? "MontserratBoldItalic" : "MontserratSemi" }}>
            {e ? e.nombre : porDefinir(l.ronda, l.orden, lado)}
          </span>
          {goles != null && (
            <span style={{ display: "flex", alignItems: "baseline", fontFamily: "MontserratBlackItalic", fontSize: fs + 3, color: gano ? acento : "#ffffff8C" }}>
              {String(goles)}
              {pen && <span style={{ fontSize: Math.round(fs * 0.65), marginLeft: 4 }}>({lado === "local" ? l.penalesLocal : l.penalesVisitante})</span>}
            </span>
          )}
        </div>
      );
    };
    return (
      <div style={{ width: ancho, display: "flex", flexDirection: "column", backgroundColor: `${liga.colorSecundario}CC`, border: `2px solid ${grande ? acento : "#ffffff33"}`, borderRadius: 14, overflow: "hidden" }}>
        {fila("local")}
        <div style={{ display: "flex", height: 1, backgroundColor: "#ffffff26" }} />
        {fila("visitante")}
        {l.golesLocal == null && l.fecha && (
          <div style={{ display: "flex", justifyContent: "center", backgroundColor: "#00000040", padding: "3px 0", fontSize: grande ? 20 : chico ? 14 : 17, color: "#ffffffCC" }}>
            {`${fmtFechaCorta(l.fecha)} · ${l.hora}`}
          </div>
        )}
      </div>
    );
  };
  const rotulo = (texto: string, tam = chico ? 17 : 21) => (
    <span style={{ fontFamily: "MontserratBoldItalic", fontSize: tam, color: acento, letterSpacing: 2 }}>{texto.toUpperCase()}</span>
  );

  // Una mitad del cuadro, de la primera ronda hacia la final
  const pisos = (mitad: 0 | 1) => {
    const alto = chico ? 14 : 20;
    const bloques = previas.flatMap((c, i) => {
      const n = c.llaves / 2;
      const lugares = c.lugares.slice(mitad * n, mitad * n + n);
      const ancho = Math.min(chico ? 340 : 440, Math.floor(ANCHO / n) - 14);
      const piso = (
        <div key={`p${i}`} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: ANCHO }}>
          <div style={{ display: "flex", width: ANCHO }}>
            {lugares.map((l, k) => (
              <div key={k} style={{ display: "flex", width: ANCHO / n, justifyContent: "center" }}>{l ? tarjeta(l, ancho) : null}</div>
            ))}
          </div>
        </div>
      );
      const lado = mitad === 0 ? "borderBottom" : "borderTop";
      // Tramo que sale de cada tarjeta y une cada par con la siguiente ronda
      const union = n > 1 ? (
        <div key={`u${i}`} style={{ display: "flex", width: ANCHO }}>
          {Array.from({ length: n / 2 }, (_, k) => {
            const a = lugares[k * 2], b = lugares[k * 2 + 1];
            const paso = ANCHO / n;
            const codo = (hay: boolean, izq: boolean) => (
              <div style={{ display: "flex", width: paso / 2, height: alto, ...(hay ? { [lado]: `3px solid ${linea}`, [izq ? "borderLeft" : "borderRight"]: `3px solid ${linea}` } : {}) }} />
            );
            const tallo = <div style={{ display: "flex", width: 3, height: alto, backgroundColor: a || b ? linea : "#ffffff00" }} />;
            const codos = <div style={{ display: "flex" }}>{codo(a != null, true)}{codo(b != null, false)}</div>;
            return (
              <div key={k} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: paso * 2 }}>
                {mitad === 0 ? codos : tallo}
                {mitad === 0 ? tallo : codos}
              </div>
            );
          })}
        </div>
      ) : (
        <div key={`u${i}`} style={{ display: "flex", width: 3, height: alto * 1.5, backgroundColor: linea }} />
      );
      return [<div key={`r${i}`} style={{ display: "flex", padding: mitad === 0 ? "0 0 6px" : "0" }}>{mitad === 0 ? rotulo(c.corto) : null}</div>, piso, union];
    });
    return mitad === 0 ? bloques : bloques.reverse();
  };

  const imagen = new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", flexDirection: "column", backgroundColor: liga.colorSecundario, fontFamily: "MontserratRegular", position: "relative" }}>
        {fondo ? (
          <img src={fondo} width={W} height={H} style={{ position: "absolute", top: 0, left: 0, width: W, height: H, objectFit: "cover" }} />
        ) : (
          <div style={{ position: "absolute", top: 0, left: 0, width: W, height: H, display: "flex" }}>
            <div style={{ position: "absolute", right: -140, top: -140, width: 480, height: 480, borderRadius: 480, backgroundColor: liga.colorPrimario, opacity: 0.5 }} />
            <div style={{ position: "absolute", left: -120, bottom: -160, width: 420, height: 420, borderRadius: 420, backgroundColor: acento, opacity: 0.25 }} />
          </div>
        )}
        <div style={{ position: "absolute", top: 0, left: 0, width: W, height: H, display: "flex", background: `linear-gradient(180deg, ${liga.colorSecundario}E6 0%, ${liga.colorSecundario}B3 35%, ${liga.colorSecundario}E6 100%)` }} />

        <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, padding: "44px 52px 34px", position: "relative" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
              {logoLiga && <img src={logoLiga} width={80} height={80} style={{ borderRadius: 16, objectFit: "contain" }} />}
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontFamily: "MontserratBoldItalic", fontSize: 30, color: "#ffffff", lineHeight: 1.1 }}>{liga.nombre}</span>
                <span style={{ fontSize: 20, color: "#ffffffB3", marginTop: 4 }}>{torneo.nombre}</span>
              </div>
            </div>
            <span style={{ fontFamily: "MontserratBlackItalic", fontSize: 46, color: acento }}>{esDirecta(torneo) ? "LLAVE" : "ELIMINATORIA"}</span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flexGrow: 1 }}>
            {pisos(0)}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, padding: "6px 0" }}>
              {rotulo(campeon ? `Campeón: ${campeon.nombre}` : "Final", campeon ? 28 : 26)}
              {tarjeta(final, 560, true)}
            </div>
            {pisos(1)}
          </div>

          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginTop: 16 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {tercero ? rotulo("Tercer lugar", 17) : null}
              {tercero ? tarjeta(tercero, 400) : null}
            </div>
            <img src={`${url.origin}/brand/logo-blanco.png`} width={214} height={45} />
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
    },
  );
  return entregarImagen(imagen, req, `eliminatoria-${slug}`);
}
