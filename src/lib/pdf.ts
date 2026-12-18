import "server-only";
import { PDFDocument } from "pdf-lib";

/** Hoja carta en puntos PDF (8.5 × 11 in). */
export const CARTA = { ancho: 612, alto: 792 };

/**
 * Arma un PDF con una imagen PNG por página (las hojas se diseñan con Satori,
 * igual que las imágenes compartibles, y se rasterizan a PNG). Cada PNG ocupa
 * la página completa.
 */
export async function pdfDePaginas(
  pngs: ArrayBuffer[],
  opciones: { titulo: string; pagina?: { ancho: number; alto: number } },
): Promise<Uint8Array> {
  const { ancho, alto } = opciones.pagina ?? CARTA;
  const doc = await PDFDocument.create();
  doc.setTitle(opciones.titulo);
  doc.setProducer("DE-SPORTS");
  doc.setCreator("DE-SPORTS");
  for (const png of pngs) {
    const img = await doc.embedPng(png);
    const page = doc.addPage([ancho, alto]);
    page.drawImage(img, { x: 0, y: 0, width: ancho, height: alto });
  }
  return doc.save();
}

/** Respuesta HTTP con el PDF (inline: se abre en el visor del navegador). */
export function respuestaPdf(bytes: Uint8Array, archivo: string): Response {
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${archivo}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
