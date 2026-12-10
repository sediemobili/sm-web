// Cliente mínimo de la Storefront API de Shopify (GraphQL), con fetch y sin SDK. Solo servidor.
// Lo usa el checkout del carrito (app/(sitio)/cotizacion/checkout.ts), que solo corre con
// NEXT_PUBLIC_COMMERCE_ENABLED=true.
//
// Token privado de Storefront (Shopify-Storefront-Private-Token): se genera en el canal headless
// de la tienda y nunca va al navegador. Variables: SHOPIFY_STORE_DOMAIN (la misma de la
// sincronización) y SHOPIFY_STOREFRONT_PRIVATE_TOKEN.
// Documentación: shopify.dev/docs/storefront-api/reference/cart/cartcreate

import { normalizar } from "@/lib/buscar";
import { VERSION_API } from "./admin";

const LIMITE_MS = 20_000;

function config() {
  const dominio = process.env.SHOPIFY_STORE_DOMAIN?.trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
  const token = process.env.SHOPIFY_STOREFRONT_PRIVATE_TOKEN?.trim();
  if (!dominio || !token) throw new Error("Faltan SHOPIFY_STORE_DOMAIN o SHOPIFY_STOREFRONT_PRIVATE_TOKEN.");
  return { dominio, token };
}

async function storefront<T>(consulta: string, variables: Record<string, unknown>, ipComprador: string | null): Promise<T> {
  const { dominio, token } = config();
  const respuesta = await fetch(`https://${dominio}/api/${VERSION_API}/graphql.json`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Shopify-Storefront-Private-Token": token,
      // Con token privado, Shopify pide la IP del comprador para no tratar todo el tráfico como uno.
      ...(ipComprador ? { "Shopify-Storefront-Buyer-IP": ipComprador } : {}),
    },
    body: JSON.stringify({ query: consulta, variables }),
    signal: AbortSignal.timeout(LIMITE_MS),
    cache: "no-store",
  });
  const texto = await respuesta.text();
  if (!respuesta.ok) throw new Error(`Storefront respondió ${respuesta.status}: ${texto}`);
  const cuerpo = JSON.parse(texto) as { data?: T; errors?: { message: string }[] };
  if (cuerpo.errors?.length) throw new Error(`Storefront: ${JSON.stringify(cuerpo.errors)}`);
  return cuerpo.data as T;
}

type VarianteShopify = {
  id: string;
  availableForSale: boolean;
  selectedOptions: { name: string; value: string }[];
};

// Una línea del carrito ya resuelta contra el catálogo del sitio: el handle de Shopify es el
// slug del sitio (lo fija la sincronización) y "opciones" son los valores de la variación del
// sitio ({ Material: "Piel" }), vacío si el producto no tiene variaciones.
export type LineaCheckout = { handle: string; opciones: string[]; cantidad: number };

export type ResultadoCheckout = { url: string } | { error: string; handle?: string };

// La variante de Shopify que corresponde a la línea: si el producto tiene una sola, esa; si
// tiene varias, la que lleva los mismos valores de opción que la variación del sitio.
function elegirVariante(variantes: VarianteShopify[], opciones: string[]) {
  if (variantes.length === 1) return variantes[0];
  const buscadas = opciones.map(normalizar);
  return variantes.find((variante) => {
    const suyas = variante.selectedOptions.map((opcion) => normalizar(opcion.value));
    return buscadas.length > 0 && buscadas.every((valor) => suyas.includes(valor));
  });
}

// Crea un carrito de Shopify con las líneas y devuelve la URL de su checkout.
export async function crearCheckout(lineas: LineaCheckout[], ipComprador: string | null): Promise<ResultadoCheckout> {
  const variantes = await Promise.all(
    lineas.map(async (linea) => {
      const datos = await storefront<{ product: { variants: { nodes: VarianteShopify[] } } | null }>(
        `query($handle: String!) {
          product(handle: $handle) { variants(first: 100) { nodes { id availableForSale selectedOptions { name value } } } }
        }`,
        { handle: linea.handle },
        ipComprador,
      );
      const variante = datos.product ? elegirVariante(datos.product.variants.nodes, linea.opciones) : undefined;
      return { linea, variante };
    }),
  );

  const faltante = variantes.find(({ variante }) => !variante?.availableForSale);
  if (faltante) return { error: "sin-variante", handle: faltante.linea.handle };

  const datos = await storefront<{
    cartCreate: { cart: { checkoutUrl: string } | null; userErrors: { message: string }[] };
  }>(
    `mutation($input: CartInput!) {
      cartCreate(input: $input) { cart { checkoutUrl } userErrors { field message } }
    }`,
    {
      input: {
        lines: variantes.map(({ linea, variante }) => ({ merchandiseId: variante!.id, quantity: linea.cantidad })),
      },
    },
    ipComprador,
  );
  if (!datos.cartCreate.cart) return { error: JSON.stringify(datos.cartCreate.userErrors) };
  return { url: datos.cartCreate.cart.checkoutUrl };
}
