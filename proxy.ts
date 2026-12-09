// Las rutas de WordPress (/wp-…, …php) las piden bots buscando instalaciones vulnerables. Aquí se
// responden con 404 antes de llegar a la aplicación: sin renderizar nada ni tocar la API de Sedie.
// El matcher hace que el proxy solo corra para esas rutas; las demás ni lo invocan.

import type { NextRequest } from "next/server";

const DE_WORDPRESS = /^\/wp-|\.php\/?$/i;

export function proxy(request: NextRequest) {
  if (!DE_WORDPRESS.test(request.nextUrl.pathname)) return;
  return new Response("Not Found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

export const config = {
  matcher: ["/(wp-.*)", "/(.*\\.php)", "/(.*\\.php/)"],
};
