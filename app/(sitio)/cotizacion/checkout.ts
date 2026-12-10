"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { COMERCIO } from "@/lib/comercio";
import { contar, tramoVolumen } from "@/lib/cotizacion/volumen";
import { getProductBySlug } from "@/lib/data";
import { crearCheckout } from "@/lib/shopify/storefront";

const esquemaRenglones = z
  .array(z.object({ slug: z.string(), variacionId: z.number().nullable(), cantidad: z.number().int().positive() }))
  .min(1);

const NO_DISPONIBLE = "No pudimos abrir el pago en línea. Solicita tu cotización y te atendemos enseguida.";

// "Comprar" del carrito: crea el carrito en Shopify y devuelve la URL del checkout. La regla de
// volumen se vuelve a comprobar aquí: con 11 piezas o más no se compra en línea.
export async function irAlCheckout(entrada: unknown): Promise<{ url: string } | { error: string }> {
  if (!COMERCIO) return { error: NO_DISPONIBLE };
  const renglones = esquemaRenglones.safeParse(entrada);
  if (!renglones.success) return { error: "Tu carrito está vacío." };
  if (tramoVolumen(contar(renglones.data).piezas) === "solo-cotizar") {
    return { error: "En pedidos de 11 piezas o más, el envío se cotiza aparte: solicita tu cotización." };
  }

  try {
    const lineas = await Promise.all(
      renglones.data.map(async ({ slug, variacionId, cantidad }) => {
        const producto = await getProductBySlug(slug);
        const variacion = producto?.variations.find((opcion) => opcion.id === variacionId);
        return { handle: slug, opciones: variacion ? Object.values(variacion.attributes) : [], cantidad };
      }),
    );
    const cabeceras = await headers();
    const ip = cabeceras.get("x-forwarded-for")?.split(",")[0]?.trim() || cabeceras.get("x-real-ip");
    const resultado = await crearCheckout(lineas, ip ?? null);
    if ("url" in resultado) return resultado;
    console.error("[checkout] Shopify no creó el carrito", resultado);
    return { error: NO_DISPONIBLE };
  } catch (error) {
    console.error("[checkout] falló", error);
    return { error: NO_DISPONIBLE };
  }
}
