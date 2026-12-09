// Sincroniza el catálogo de Sedie hacia Shopify, como borradores (lib/shopify/sincronizar.ts).
//
// La lanza Vercel Cron cada madrugada (vercel.json), que manda Authorization: Bearer CRON_SECRET.
// A mano se lanza igual, con el mismo encabezado:
//   curl -H "Authorization: Bearer $CRON_SECRET" https://sediemobili.com/api/sincronizar-shopify/
// Cada ejecución trabaja unos 4 minutos; si queda trabajo, la respuesta lo dice en "pendientes" y
// la siguiente ejecución sigue donde se quedó.

import { timingSafeEqual } from "node:crypto";
import { sincronizar } from "@/lib/shopify/sincronizar";

// La sincronización trabaja 240 s como mucho; el resto es margen para guardar el estado.
export const maxDuration = 300;

function autorizada(request: Request) {
  const secreto = process.env.CRON_SECRET?.trim();
  if (!secreto) return false;
  const esperado = Buffer.from(`Bearer ${secreto}`);
  const recibido = Buffer.from(request.headers.get("authorization") ?? "");
  return recibido.length === esperado.length && timingSafeEqual(recibido, esperado);
}

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET?.trim()) {
    console.error("[shopify] falta CRON_SECRET: la sincronización no se puede lanzar");
    return Response.json({ error: "Sin configurar" }, { status: 503 });
  }
  if (!autorizada(request)) return Response.json({ error: "No autorizado" }, { status: 401 });

  try {
    const resumen = await sincronizar();
    return Response.json(resumen, { status: resumen.estado === "ocupada" ? 409 : 200 });
  } catch (error) {
    console.error("[shopify] la sincronización falló:", error);
    return Response.json({ error: error instanceof Error ? error.message : "Error" }, { status: 500 });
  }
}
