import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: __dirname,
  },
  // Review del sitio en dev vía Tailscale: sin esto el HMR (webpack-hmr) tira
  // errores de WebSocket en la consola del navegador al entrar por la IP
  allowedDevOrigins: ["100.92.10.40"],
  experimental: {
    // Las imágenes se comprimen en el cliente (lib/image-client.ts) antes de
    // subirse; este límite es la red de seguridad. Vercel corta a 4.5 MB por
    // request, así que no tiene sentido subirlo más.
    serverActions: { bodySizeLimit: "4mb" },
  },
  // Las imágenes compartibles leen fuentes del filesystem en runtime y usan
  // sharp (binario nativo). Sin esto el file-tracing de Vercel puede dejar
  // fuera las fuentes o la librería libvips de Linux (error en producción:
  // "libvips-cpp.so... cannot open shared object file").
  outputFileTracingIncludes: Object.fromEntries(
    [
      "/api/rol/[liga]/[torneoId]/[jornada]",
      "/api/rol-og/[liga]/[torneoId]/[jornada]/imagen.jpg",
      "/api/tabla/[liga]/[torneoId]",
      "/api/llave/[liga]/[torneoId]",
      "/api/goleo/[liga]/[torneoId]",
      "/api/goleo-top/[liga]/[torneoId]",
      "/api/tabla-og/[liga]/[torneoId]/imagen.jpg",
      "/api/goleo-og/[liga]/[torneoId]/imagen.jpg",
      "/api/og/[liga]/imagen.jpg",
      "/api/cedula/[partidoId]",
      "/api/credenciales/[equipoId]",
    ].map((ruta) => [ruta, [
      "./src/assets/fonts/**",
      "./node_modules/sharp/**",
      "./node_modules/@img/sharp-linux-x64/**",
      "./node_modules/@img/sharp-libvips-linux-x64/**",
    ]])
  ),
  images: {
    // Logos y fondos servidos desde Supabase Storage
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" },
    ],
  },
};

export default nextConfig;
