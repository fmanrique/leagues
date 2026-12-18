import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type sharpModulo from "sharp";

/** Carga una fuente empaquetada para Satori (rutas incluidas vía outputFileTracingIncludes). */
export async function fontOg(file: string): Promise<ArrayBuffer> {
  const buf = await readFile(join(process.cwd(), "src", "assets", "fonts", file));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

/**
 * sharp se carga al usarse (no al importar el módulo): si su binario nativo
 * no está disponible en el servidor, las imágenes se entregan en PNG en vez
 * de tumbar la ruta con un error 500.
 */
type Sharp = typeof sharpModulo;
let sharpCargado: Promise<Sharp | null> | null = null;
function cargarSharp(): Promise<Sharp | null> {
  sharpCargado ??= import("sharp")
    .then((m) => ((m as { default?: Sharp }).default ?? m) as Sharp)
    .catch((e) => {
      console.error("[og] sharp no disponible; se entrega PNG:", e instanceof Error ? e.message : e);
      return null;
    });
  return sharpCargado;
}

const FORMATOS_SATORI = ["image/png", "image/jpeg"];
const MAX_IMAGEN = 6 * 1024 * 1024;

/**
 * Devuelve la URL sólo si la imagen es utilizable por Satori (PNG/JPEG y de un
 * tamaño razonable). Cualquier otra cosa devuelve null para que la imagen se
 * genere sin ella en vez de fallar por completo.
 */
export async function imagenUsable(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { method: "HEAD" });
    if (!res.ok) return null;
    const tipo = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    const largo = Number(res.headers.get("content-length") ?? 0);
    if (!FORMATOS_SATORI.includes(tipo)) {
      console.warn(`[og] imagen ignorada por formato ${tipo}: ${url}`);
      return null;
    }
    if (largo > MAX_IMAGEN) {
      console.warn(`[og] imagen ignorada por tamaño (${largo} bytes): ${url}`);
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

/**
 * Como imagenUsable, pero además convierte a PNG las imágenes WebP (las fotos
 * y logos que se suben se optimizan a WebP en el navegador y Satori no las lee).
 * Devuelve la URL tal cual (PNG/JPEG), un data URI PNG (WebP convertido) o null.
 */
export async function imagenParaSatori(url: string | null, lado = 400): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const tipo = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_IMAGEN) return null;
    if (FORMATOS_SATORI.includes(tipo)) return url;
    if (tipo !== "image/webp") return null;
    const sharp = await cargarSharp();
    if (!sharp) return null;
    const png = await sharp(buf).resize(lado, lado, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch {
    return null;
  }
}

/** URL absoluta a partir del origin de la request (para archivos subidos en local). */
export function absolutaDesde(origin: string) {
  return (u: string | null | undefined) => (u ? (u.startsWith("http") ? u : `${origin}${u}`) : null);
}

/**
 * Convierte la salida PNG de Satori (ImageResponse) a JPEG. Los crawlers de
 * redes sociales (Facebook/X) son quisquillosos con las og:image dinámicas:
 * JPEG con URL limpia terminada en .jpg es lo que funciona de forma confiable.
 */
export async function comoJpeg(imagen: Response, nombreArchivo: string, cacheSegundos = 300): Promise<Response> {
  const png = Buffer.from(await imagen.arrayBuffer());
  const sharp = await cargarSharp();
  let jpeg: Buffer | null = null;
  try {
    jpeg = sharp ? await sharp(png).flatten({ background: "#0f172a" }).jpeg({ quality: 88 }).toBuffer() : null;
  } catch (e) {
    console.error("[og] no se pudo convertir a JPEG; se entrega PNG:", e instanceof Error ? e.message : e);
  }
  const cuerpo = jpeg ?? png;
  return new Response(new Uint8Array(cuerpo), {
    headers: {
      "Content-Type": jpeg ? "image/jpeg" : "image/png",
      "Content-Length": String(cuerpo.length),
      "Cache-Control": `public, s-maxage=${cacheSegundos}, stale-while-revalidate=${cacheSegundos * 2}`,
      "Content-Disposition": `inline; filename="${nombreArchivo}"`,
    },
  });
}

/**
 * Entrega una imagen compartible (rol, tabla, goleo):
 * - por defecto en WebP calidad 70 para mostrarla en la página (~20× más
 *   ligera que el PNG, misma resolución);
 * - con `?formato=png` el PNG original, para descargar o compartir.
 * Si la URL trae `?v=` (versión de los datos), la imagen no cambia mientras
 * no cambien los datos: se guarda en el CDN y en el navegador por un año, y
 * solo se genera de nuevo cuando la página pide una versión nueva.
 */
export async function entregarImagen(imagen: Response, req: Request, nombreArchivo: string): Promise<Response> {
  const url = new URL(req.url);
  const png = Buffer.from(await imagen.arrayBuffer());
  let webp: Buffer | null = null;
  if (url.searchParams.get("formato") !== "png") {
    const sharp = await cargarSharp();
    try {
      webp = sharp ? await sharp(png).webp({ quality: 70 }).toBuffer() : null;
    } catch (e) {
      console.error("[og] no se pudo convertir a WebP; se entrega PNG:", e instanceof Error ? e.message : e);
    }
  }
  const comoPng = !webp;
  const cuerpo = webp ?? png;
  const cache = url.searchParams.get("v")
    ? "public, max-age=31536000, s-maxage=31536000, immutable"
    : "public, s-maxage=60, stale-while-revalidate=120";
  return new Response(new Uint8Array(cuerpo), {
    headers: {
      "Content-Type": comoPng ? "image/png" : "image/webp",
      "Content-Length": String(cuerpo.length),
      "Cache-Control": cache,
      "Content-Disposition": `inline; filename="${nombreArchivo}.${comoPng ? "png" : "webp"}"`,
    },
  });
}
