"use client";
import { Icono } from "@/components/Icono";
import { useState } from "react";

/**
 * Carrusel + acciones de descarga/compartir para imágenes generadas con el
 * branding de la liga (rol de juegos, tabla de posiciones, goleo). Con una
 * sola imagen no hay flechas ni miniaturas; con varias se navega y las
 * acciones aplican a la imagen visible.
 */
export default function ImagenCarrusel({ paginas, alt, archivoBase, titulo, cajaTitulo, descripcion, notaPreview }: {
  paginas: string[]; // URLs de cada imagen, en orden
  alt: string;
  archivoBase: string; // "tabla-liga-mty"
  titulo: string; // texto al compartir
  cajaTitulo: string; // encabezado del panel de acciones
  descripcion: string;
  notaPreview?: string; // nota sobre la vista previa del link (desktop)
}) {
  const [idx, setIdx] = useState(0);
  const varias = paginas.length > 1;
  const actual = paginas[idx];
  const nombreArchivo = varias ? `${archivoBase}-parte-${idx + 1}.png` : `${archivoBase}.png`;

  return (
    <div className="grid lg:grid-cols-[minmax(0,480px)_1fr] gap-8 items-start">
      <div>
        <div className="relative">
          {/* Todas las páginas se montan y precargan: cambiar de imagen es
              instantáneo en vez de esperar la generación de cada PNG */}
          {paginas.map((url, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={url}
              src={url}
              alt={i === idx ? `${alt}${varias ? `, parte ${i + 1} de ${paginas.length}` : ""}` : ""}
              width={1080}
              height={1350}
              className={`w-full rounded-2xl border border-ink-200 shadow-lg ${i === idx ? "" : "hidden"}`}
            />
          ))}
          {varias && (
            <>
              <button
                onClick={() => setIdx((i) => (i - 1 + paginas.length) % paginas.length)}
                aria-label="Imagen anterior"
                className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/40 hover:bg-black/60 text-white text-xl font-bold backdrop-blur-sm transition-colors"
              >
                ‹
              </button>
              <button
                onClick={() => setIdx((i) => (i + 1) % paginas.length)}
                aria-label="Imagen siguiente"
                className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/40 hover:bg-black/60 text-white text-xl font-bold backdrop-blur-sm transition-colors"
              >
                ›
              </button>
              <span className="absolute bottom-3 right-3 rounded-full bg-black/50 text-white text-xs font-bold px-2.5 py-1 backdrop-blur-sm">
                {idx + 1} / {paginas.length}
              </span>
            </>
          )}
        </div>

        {/* Miniaturas */}
        {varias && (
          <div className="flex gap-2.5 mt-3 overflow-x-auto pb-1" role="tablist" aria-label="Partes de la imagen">
            {paginas.map((url, i) => (
              <button
                key={url}
                role="tab"
                aria-selected={i === idx}
                aria-label={`Parte ${i + 1}`}
                onClick={() => setIdx(i)}
                className={`flex-shrink-0 rounded-lg overflow-hidden border-2 transition-all ${
                  i === idx ? "shadow-md" : "border-transparent opacity-60 hover:opacity-100"
                }`}
                style={i === idx ? { borderColor: "var(--lg-primario)" } : undefined}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt="" width={64} height={80} className="w-16 h-20 object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* En pantalla va la versión WebP ligera; descargar y compartir usan el PNG original */}
      <AccionesCompartir
        imgUrl={`${actual}${actual.includes("?") ? "&" : "?"}formato=png`}
        nombreArchivo={nombreArchivo}
        titulo={titulo}
        cajaTitulo={cajaTitulo}
        descripcion={descripcion}
        notaPreview={notaPreview}
      />
    </div>
  );
}

function IconoWhatsApp() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden>
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.07.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.62.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.42.25-.7.25-1.29.17-1.42-.07-.12-.27-.2-.57-.35zM12.04 21.5h-.01a9.45 9.45 0 0 1-4.82-1.32l-.35-.21-3.58.94.96-3.49-.23-.36a9.43 9.43 0 0 1-1.45-5.03c0-5.22 4.25-9.47 9.48-9.47 2.53 0 4.91.99 6.7 2.78a9.41 9.41 0 0 1 2.77 6.7c0 5.22-4.25 9.46-9.47 9.46zm8.06-17.53A11.33 11.33 0 0 0 12.04.63C5.76.63.65 5.74.65 12.02c0 2.01.52 3.97 1.52 5.69L.55 23.63l6.06-1.59a11.36 11.36 0 0 0 5.43 1.38h.01c6.28 0 11.39-5.11 11.39-11.39 0-3.04-1.18-5.9-3.34-8.06z" />
    </svg>
  );
}

function IconoEnlace() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5" />
      <path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5" />
    </svg>
  );
}

function IconoFacebook() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5" aria-hidden>
      <path d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07c0 6.02 4.39 11.02 10.13 11.93v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.7 4.53-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.95.93-1.95 1.89v2.26h3.32l-.53 3.49h-2.79V24C19.61 23.09 24 18.09 24 12.07z" />
    </svg>
  );
}

function IconoX() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5" aria-hidden>
      <path d="M18.9 1.15h3.68l-8.04 9.19L24 22.85h-7.41l-5.8-7.58-6.64 7.58H.47l8.6-9.83L0 1.15h7.59l5.24 6.93 6.07-6.93zm-1.29 19.5h2.04L6.49 3.24H4.3l13.31 17.41z" />
    </svg>
  );
}

function IconoLinkedIn() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5" aria-hidden>
      <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.55V9h3.57v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.72v20.55C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.72C24 .77 23.2 0 22.22 0z" />
    </svg>
  );
}

/**
 * Copia texto al portapapeles. La API moderna solo existe en HTTPS; en HTTP
 * (p. ej. revisiones por IP) se usa el método clásico con un textarea.
 */
async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    /* sigue con el método clásico */
  }
  const area = document.createElement("textarea");
  area.value = texto;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

function AccionesCompartir({ imgUrl, nombreArchivo, titulo, cajaTitulo, descripcion, notaPreview }: {
  imgUrl: string; nombreArchivo: string; titulo: string;
  cajaTitulo: string; descripcion: string; notaPreview?: string;
}) {
  const [msg, setMsg] = useState<string | null>(null);

  /** URL actual de la página (incluye torneo y jornada) para compartir. */
  const urlActual = () => (typeof window !== "undefined" ? window.location.href : "");

  const abrirShare = (red: "facebook" | "x" | "linkedin") => {
    const url = encodeURIComponent(urlActual());
    const texto = encodeURIComponent(titulo);
    const destinos = {
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${url}`,
      x: `https://twitter.com/intent/tweet?url=${url}&text=${texto}`,
      linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${url}`,
    };
    window.open(destinos[red], "_blank", "noopener,noreferrer,width=640,height=560");
  };

  const copiarEnlace = async () => {
    setMsg(await copiarTexto(urlActual())
      ? "Enlace copiado: pégalo donde quieras compartirlo"
      : "No se pudo copiar; copia la dirección de la barra del navegador");
    setTimeout(() => setMsg(null), 3000);
  };

  /**
   * WhatsApp con la IMAGEN (no solo el link):
   * - celular: menú de compartir del sistema con el PNG adjunto;
   * - computadora: copia el PNG al portapapeles y abre WhatsApp con el texto
   *   listo; al elegir el chat se pega con Cmd/Ctrl+V. Si el navegador no deja
   *   copiar imágenes (HTTP, Firefox), descarga el PNG para arrastrarlo.
   */
  const compartirWhatsApp = async () => {
    const tactil = window.matchMedia("(pointer: coarse)").matches;
    if (tactil) {
      try {
        const blob = await (await fetch(imgUrl)).blob();
        const file = new File([blob], nombreArchivo, { type: "image/png" });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], text: titulo });
          return;
        }
      } catch {
        return; // canceló el menú de compartir
      }
    }
    // La copia arranca primero (requiere que la página tenga el foco) y la
    // ventana se abre en el mismo clic para que el navegador no la bloquee
    const textoWa = encodeURIComponent(`${titulo}\n${urlActual()}`);
    let copia: Promise<void> | null = null;
    try {
      if (window.isSecureContext && "ClipboardItem" in window && navigator.clipboard?.write) {
        // El blob va como promesa para conservar el permiso del clic (Safari)
        const blob = fetch(imgUrl).then((r) => r.blob()).then((b) => new Blob([b], { type: "image/png" }));
        copia = navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      }
    } catch {
      copia = null;
    }
    const ventana = window.open("about:blank", "_blank");
    let copiada = false;
    if (copia) {
      try {
        await copia;
        copiada = true;
      } catch {
        copiada = false;
      }
    }
    if (!copiada) {
      const a = document.createElement("a");
      a.href = imgUrl;
      a.download = nombreArchivo;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    const destino = `https://wa.me/?text=${textoWa}`;
    if (ventana) ventana.location.href = destino;
    else window.open(destino, "_blank", "noopener,noreferrer");
    setMsg(copiada
      ? "Imagen copiada. En WhatsApp elige el chat y pégala con Cmd+V (Mac) o Ctrl+V (Windows)."
      : "Imagen descargada. En WhatsApp elige el chat y arrastra la imagen al mensaje.");
    setTimeout(() => setMsg(null), 9000);
  };

  // Mobile: share nativo con la imagen adjunta (WhatsApp/Instagram directo)
  const compartirNativo = async () => {
    try {
      const res = await fetch(imgUrl);
      const blob = await res.blob();
      const file = new File([blob], nombreArchivo, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: titulo, text: titulo });
        return;
      }
      if (!(await copiarTexto(urlActual()))) return;
      setMsg("Enlace copiado al portapapeles");
      setTimeout(() => setMsg(null), 3000);
    } catch {
      /* usuario canceló el share */
    }
  };

  const iconBtn =
    "inline-flex items-center justify-center w-11 h-11 rounded-xl border-2 transition-colors";
  const hoverOn = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.style.backgroundColor = "var(--lg-primario)";
    e.currentTarget.style.color = "#fff";
  };
  const hoverOff = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.style.backgroundColor = "transparent";
    e.currentTarget.style.color = "var(--lg-primario)";
  };

  return (
    <div className="bg-white rounded-2xl border border-ink-200 shadow-sm p-6 space-y-4">
      <h3 className="font-bold text-ink-900">{cajaTitulo}</h3>
      <p className="text-sm text-ink-500">{descripcion}</p>

      <div className="flex flex-wrap items-center gap-3">
        <a
          href={imgUrl}
          download={nombreArchivo}
          className="inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white transition-opacity hover:opacity-90"
          style={{ backgroundColor: "var(--lg-primario)" }}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 4v11" />
            <path d="M7 10.5l5 5 5-5" />
            <path d="M5 20h14" />
          </svg>
          Descargar imagen
        </a>

        {/* Solo mobile: share nativo con la imagen adjunta */}
        <button
          onClick={compartirNativo}
          className="sm:hidden inline-flex items-center gap-2 rounded-xl border-2 px-5 py-3 text-sm font-bold"
          style={{ borderColor: "var(--lg-primario)", color: "var(--lg-primario)" }}
        >
          <Icono nombre="compartir" className="text-lg" /> Compartir
        </button>
      </div>

      {/* Compartir en redes: se comparte el link de esta página */}
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <span className="text-sm font-semibold text-ink-700 basis-full sm:basis-auto">Compartir en:</span>
        <button
          onClick={compartirWhatsApp}
          aria-label="Compartir en WhatsApp"
          title="WhatsApp"
          className={iconBtn}
          style={{ borderColor: "var(--lg-primario)", color: "var(--lg-primario)" }}
          onMouseEnter={hoverOn}
          onMouseLeave={hoverOff}
        >
          <IconoWhatsApp />
        </button>
        <button
          onClick={() => abrirShare("facebook")}
          aria-label="Compartir en Facebook"
          title="Facebook"
          className={iconBtn}
          style={{ borderColor: "var(--lg-primario)", color: "var(--lg-primario)" }}
          onMouseEnter={hoverOn}
          onMouseLeave={hoverOff}
        >
          <IconoFacebook />
        </button>
        <button
          onClick={() => abrirShare("x")}
          aria-label="Compartir en X (Twitter)"
          title="X (Twitter)"
          className={iconBtn}
          style={{ borderColor: "var(--lg-primario)", color: "var(--lg-primario)" }}
          onMouseEnter={hoverOn}
          onMouseLeave={hoverOff}
        >
          <IconoX />
        </button>
        <button
          onClick={() => abrirShare("linkedin")}
          aria-label="Compartir en LinkedIn"
          title="LinkedIn"
          className={iconBtn}
          style={{ borderColor: "var(--lg-primario)", color: "var(--lg-primario)" }}
          onMouseEnter={hoverOn}
          onMouseLeave={hoverOff}
        >
          <IconoLinkedIn />
        </button>
        <button
          onClick={copiarEnlace}
          aria-label="Copiar enlace"
          title="Copiar enlace"
          className={iconBtn}
          style={{ borderColor: "var(--lg-primario)", color: "var(--lg-primario)" }}
          onMouseEnter={hoverOn}
          onMouseLeave={hoverOff}
        >
          <IconoEnlace />
        </button>
      </div>

      {msg && <p className="text-sm font-semibold text-ink-600">{msg}</p>}
      <p className="text-xs text-ink-400 sm:hidden">
        En el celular, &ldquo;Compartir&rdquo; abre WhatsApp/Instagram directamente con la imagen adjunta.
      </p>
      {notaPreview && <p className="text-xs text-ink-400 hidden sm:block">{notaPreview}</p>}
    </div>
  );
}
