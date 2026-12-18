"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { Icono } from "@/components/Icono";
import { FormError, SubmitButton, inputCls } from "@/components/admin/ui";
import { compressImage, IMAGE_PRESETS } from "@/lib/image-client";
import { MAX_BANNERS, BANNER_ANCHO, BANNER_ALTO } from "@/lib/banners";
import { crearBanner, actualizarBanner, eliminarBanner, moverBanner, type ActionState } from "./actions";

export interface BannerRow { id: string; imagenUrl: string; enlace: string | null }

const AYUDA_ENLACE = "Opcional: a dónde lleva al hacer clic (tu tienda, Facebook, inscripciones…)";

/**
 * Banners de la liga (de 1 a 3): carrusel de su página pública, entre el
 * nombre de la liga y el menú. Cada banner se guarda por separado.
 */
export default function BannersAdmin({ banners }: { banners: BannerRow[] }) {
  return (
    <section className="bg-white rounded-xl border border-ink-200 shadow-sm p-6 space-y-5">
      <div>
        <h3 className="font-bold text-ink-900">Banners de la página pública</h3>
        <p className="text-sm text-ink-500 mt-1">
          De 1 a {MAX_BANNERS} imágenes que rotan solas arriba del menú de tu página pública. Medida
          recomendada: <strong>{BANNER_ANCHO}×{BANNER_ALTO}</strong> (horizontal, 4 a 1). En la página se muestra
          con un alto máximo de 200 px y se recorta arriba y abajo: deja lo importante en la franja del centro.
        </p>
      </div>

      {banners.map((b, i) => (
        <BannerExistente key={b.id} banner={b} posicion={i} total={banners.length} />
      ))}

      {banners.length < MAX_BANNERS ? (
        <BannerNuevo key={banners.length} />
      ) : (
        <p className="text-xs text-ink-400">Ya tienes {MAX_BANNERS} banners, el máximo. Quita uno para agregar otro.</p>
      )}
    </section>
  );
}

/** Selector de imagen que la optimiza en el navegador antes de subirla. */
function ArchivoBanner({ onPreview }: { onPreview: (url: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [estado, setEstado] = useState<string | null>(null);
  const cambiar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) { onPreview(null); setEstado(null); return; }
    onPreview(URL.createObjectURL(file));
    setEstado("Optimizando…");
    try {
      const opt = await compressImage(file, IMAGE_PRESETS.banner);
      if (opt !== file && ref.current) {
        const dt = new DataTransfer();
        dt.items.add(opt);
        ref.current.files = dt.files;
        onPreview(URL.createObjectURL(opt));
      }
      setEstado(null);
    } catch {
      setEstado(null);
    }
  };
  return (
    <div className="flex items-center gap-2">
      <input
        ref={ref}
        name="imagen"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={cambiar}
        aria-label="Imagen del banner"
        className="text-sm text-ink-600 file:mr-3 file:rounded-lg file:border-0 file:bg-azul-600 file:px-3 file:py-2 file:text-xs file:font-bold file:text-white hover:file:bg-azul-700"
      />
      {estado && <span className="text-xs font-semibold text-ink-500">{estado}</span>}
    </div>
  );
}

function Vista({ url }: { url: string | null }) {
  return (
    <div className="w-full aspect-[4/1] max-h-[200px] rounded-xl border border-ink-200 bg-ink-100 overflow-hidden flex items-center justify-center">
      {url
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={url} alt="" className="w-full h-full object-cover" />
        : <span className="text-xs text-ink-400">Vista previa del banner</span>}
    </div>
  );
}

function BannerNuevo() {
  const [state, action] = useActionState<ActionState, FormData>(crearBanner, {});
  const [preview, setPreview] = useState<string | null>(null);
  return (
    <form action={action} className="rounded-xl border border-dashed border-ink-300 p-4 space-y-3">
      <p className="text-sm font-semibold text-ink-700"><Icono nombre="mas" className="mr-1" /> Agregar banner</p>
      <Vista url={preview} />
      <ArchivoBanner onPreview={setPreview} />
      <input name="enlace" type="text" inputMode="url" placeholder="https://… (opcional)" aria-label="Enlace del banner" className={inputCls} />
      <p className="text-xs text-ink-400 -mt-1">{AYUDA_ENLACE}</p>
      <FormError error={state.error} />
      <SubmitButton pendingLabel="Subiendo…">Agregar banner</SubmitButton>
    </form>
  );
}

function BannerExistente({ banner, posicion, total }: { banner: BannerRow; posicion: number; total: number }) {
  const [state, action] = useActionState<ActionState, FormData>(actualizarBanner, {});
  const [preview, setPreview] = useState<string | null>(null);
  // "Guardado" se muestra 3 s después de cada guardado exitoso
  const [vencido, setVencido] = useState<ActionState | null>(null);
  useEffect(() => {
    if (!state.ok) return;
    const t = setTimeout(() => setVencido(state), 3000);
    return () => clearTimeout(t);
  }, [state]);
  const guardado = state.ok && vencido !== state;

  return (
    <div className="rounded-xl border border-ink-200 p-4 space-y-3">
      <div className="flex items-center gap-2">
        <span className="text-sm font-bold text-ink-900">Banner {posicion + 1}</span>
        <span className="ml-auto flex items-center gap-1">
          <form action={moverBanner}>
            <input type="hidden" name="id" value={banner.id} />
            <input type="hidden" name="dir" value="arriba" />
            <button type="submit" disabled={posicion === 0} aria-label="Mover antes" title="Mover antes"
              className="w-8 h-8 rounded-lg border border-ink-200 text-ink-600 hover:bg-ink-50 disabled:opacity-30">
              <Icono nombre="flecha-izq" />
            </button>
          </form>
          <form action={moverBanner}>
            <input type="hidden" name="id" value={banner.id} />
            <input type="hidden" name="dir" value="abajo" />
            <button type="submit" disabled={posicion === total - 1} aria-label="Mover después" title="Mover después"
              className="w-8 h-8 rounded-lg border border-ink-200 text-ink-600 hover:bg-ink-50 disabled:opacity-30">
              <Icono nombre="flecha-der" />
            </button>
          </form>
          <form action={eliminarBanner}>
            <input type="hidden" name="id" value={banner.id} />
            <button type="submit" aria-label="Quitar banner" title="Quitar banner"
              className="w-8 h-8 rounded-lg border border-red-200 text-red-500 hover:bg-red-50">
              <Icono nombre="papelera" />
            </button>
          </form>
        </span>
      </div>
      <form action={action} className="space-y-3">
        <input type="hidden" name="id" value={banner.id} />
        <Vista url={preview ?? banner.imagenUrl} />
        <ArchivoBanner onPreview={setPreview} />
        <input name="enlace" type="text" inputMode="url" defaultValue={banner.enlace ?? ""} placeholder="https://… (opcional)"
          aria-label={`Enlace del banner ${posicion + 1}`} className={inputCls} />
        <p className="text-xs text-ink-400 -mt-1">{AYUDA_ENLACE}. Para cambiar la imagen, elige otra arriba.</p>
        <FormError error={state.error} />
        <div className="flex items-center gap-3">
          <SubmitButton pendingLabel="Guardando…">Guardar banner</SubmitButton>
          {guardado && <span className="text-sm font-semibold text-lima-800"><Icono nombre="check" className="mr-1" />Guardado</span>}
        </div>
      </form>
    </div>
  );
}
