// Cliente de la API de catálogo de Sedie (solo lectura). Solo corre en el servidor: la clave sale
// de SEDIE_API_KEY, que no lleva el prefijo NEXT_PUBLIC_ y por eso nunca entra en el bundle del
// navegador. Documentación: https://sedie-wiki.vercel.app/api/external/v1/openapi.json

import { cacheLife } from "next/cache";

const API = "https://sedie-wiki.vercel.app/api/external/v1";
const POR_PAGINA = 200;

// La API admite 60 solicitudes por minuto. Dentro de un mismo proceso se espacian a una por
// segundo; ante un 429 se espera 10, 20 y 40 s, y ante un 500 se reintenta una vez.
const INTERVALO_MS = 1000;
const ESPERAS_429_MS = [10_000, 20_000, 40_000];
const PAUSA_429_MS = 60_000;
let listadoEnPausaHasta = 0;
let detalleEnPausaHasta = 0;

// Cada imagen del producto, clasificada por la API. "plano" es el dibujo de cotas: nunca es una
// foto de producto.
export type ImagenApi = {
  tipo: "principal" | "galeria" | "plano" | "acabado" | "detalle";
  url: string;
  orden: number;
  ancho: number | null;
  alto: number | null;
};

export type ProductoApi = {
  slug: string;
  sku: string | null;
  nombre: string;
  categoria: string;
  tipo: string | null;
  // Línea comercial ("Línea Quadri"…); la mayoría no tiene.
  linea: string | null;
  disponible: boolean;
  precio_base: number | null;
  precios_por_material: Record<string, number> | null;
  descripcion: string | null;
  especificaciones: { etiqueta: string; valor: string }[] | null;
  imagen_principal: string | null;
  // Llega en el listado y en el detalle.
  imagenes: ImagenApi[] | null;
  acabados: { id: string; label: string; description: string | null; imagen_url: string | null }[] | null;
  // Última modificación del registro, imágenes incluidas (ISO). La usa la sincronización con Shopify.
  actualizado: string;
};

export type ProductoDetalleApi = ProductoApi & {
  galeria: string[] | null;
  documentos: { nombre: string; url: string }[] | null;
};

class ErrorApi extends Error {
  readonly status: number;

  constructor(status: number, mensaje: string) {
    super(mensaje);
    this.status = status;
  }
}

const esperar = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));

// Cola de turnos compartida por todas las llamadas del proceso: entre una salida y la
// siguiente pasa al menos un segundo.
let ultimaSalida = 0;
let turno: Promise<void> = Promise.resolve();
function ritmo() {
  turno = turno.then(async () => {
    const espera = ultimaSalida + INTERVALO_MS - Date.now();
    if (espera > 0) await esperar(espera);
    ultimaSalida = Date.now();
  });
  return turno;
}

// esperarEn429: false hace que un 429 falle al momento, sin las esperas de arriba. Lo usan el
// listado y el detalle: los pide un render, que Next corta a los 50 s, y ante un fallo hay a qué
// volver (lo que haya en caché o, para el listado, la copia de respaldo).
async function pedir<T>(ruta: string, { esperarEn429 = true } = {}): Promise<T | null> {
  const clave = process.env.SEDIE_API_KEY?.trim();
  if (!clave) throw new Error("Falta SEDIE_API_KEY: hace falta para DATA_SOURCE=sedie-api.");

  let intentos429 = 0;
  let reintento500 = false;
  for (;;) {
    await ritmo();
    const respuesta = await fetch(`${API}${ruta}`, {
      headers: { Authorization: `Bearer ${clave}`, Accept: "application/json" },
    });
    // Una línea por solicitud real: con la caché, cada una es un fallo de caché.
    console.info(`[sedie-api] GET ${ruta} → ${respuesta.status}`);
    if (respuesta.ok) return (await respuesta.json()) as T;
    if (respuesta.status === 404) return null;
    if (respuesta.status === 429 && esperarEn429 && intentos429 < ESPERAS_429_MS.length) {
      await esperar(ESPERAS_429_MS[intentos429++]);
      continue;
    }
    if (respuesta.status >= 500 && !reintento500) {
      reintento500 = true;
      continue;
    }
    throw new ErrorApi(respuesta.status, `API de Sedie: HTTP ${respuesta.status} en ${ruta}`);
  }
}

// Listado completo: con 434 productos y 200 por página son 3 solicitudes.
//
// Va en la caché remota ("use cache: remote"; en Vercel, su Runtime Cache), compartida por todas
// las instancias y rutas: así se pide a la API una vez por hora y no una vez por instancia, que es
// lo que hace la caché en memoria de "use cache" en un entorno serverless. Pesa unos 0,7 MB, por
// debajo de los 2 MB que admite una entrada.
//
// Pasada la hora, la siguiente lectura sirve el listado guardado y lo renueva en segundo plano.
// Si esa renovación falla (un 429, por ejemplo), Next la descarta y sigue sirviendo el anterior:
// por eso expire es de una semana, el tiempo que el sitio aguanta con la API caída.
//
// Un 429 falla al momento y deja el listado en pausa en este proceso durante PAUSA_429_MS: mientras
// la API limita, cada lectura que intente renovar el listado no vuelve a pedirlo.
export async function listarProductos(): Promise<ProductoApi[]> {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 3600, expire: 604_800 });
  if (Date.now() < listadoEnPausaHasta) {
    throw new ErrorApi(429, "API de Sedie: listado en pausa tras un 429");
  }
  const productos: ProductoApi[] = [];
  for (let pagina = 1, total = Infinity; productos.length < total; pagina++) {
    const respuesta = await pedir<{ total: number; productos: ProductoApi[] }>(
      `/productos?page=${pagina}&pageSize=${POR_PAGINA}`,
      { esperarEn429: false },
    ).catch((error: unknown) => {
      if (error instanceof ErrorApi && error.status === 429) listadoEnPausaHasta = Date.now() + PAUSA_429_MS;
      throw error;
    });
    if (!respuesta || respuesta.productos.length === 0) break;
    total = respuesta.total;
    productos.push(...respuesta.productos);
  }
  return productos;
}

// Listado sin caché para la sincronización con Shopify (lib/shopify): solo los productos
// modificados desde una fecha ISO, o todos si es null. No pasa por la caché del sitio: cada
// ejecución necesita los datos al momento. Va al mismo ritmo de una solicitud por segundo.
export async function listarProductosModificados(desde: string | null): Promise<ProductoApi[]> {
  const productos: ProductoApi[] = [];
  const filtro = desde ? `&modificado_desde=${encodeURIComponent(desde)}` : "";
  for (let pagina = 1, total = Infinity; productos.length < total; pagina++) {
    const respuesta = await pedir<{ total: number; productos: ProductoApi[] }>(
      `/productos?page=${pagina}&pageSize=${POR_PAGINA}${filtro}`,
    );
    if (!respuesta || respuesta.productos.length === 0) break;
    total = respuesta.total;
    productos.push(...respuesta.productos);
  }
  return productos;
}

// Detalle de un producto, con galería y documentos. Se revalida cada 24 horas; null si no existe.
//
// Como el listado, va en la caché remota, compartida por todas las instancias: cada ficha se pide
// a la API una vez al día y no una vez por instancia. Una ficha pesa como mucho unos 6,5 KB, muy
// por debajo de los 2 MB por entrada. Si la renovación falla, Next sigue sirviendo la anterior.
//
// Un 429 falla al momento, sin esperas, y deja el detalle en pausa en este proceso durante
// PAUSA_429_MS: un render no puede esperar 70 s, Next lo corta a los 50.
export async function detalleProducto(slug: string): Promise<ProductoDetalleApi | null> {
  "use cache: remote";
  cacheLife("days");
  if (Date.now() < detalleEnPausaHasta) {
    throw new ErrorApi(429, "API de Sedie: detalle en pausa tras un 429");
  }
  const respuesta = await pedir<{ producto: ProductoDetalleApi }>(
    `/productos/lookup?slug=${encodeURIComponent(slug)}`,
    { esperarEn429: false },
  ).catch((error: unknown) => {
    if (error instanceof ErrorApi && error.status === 429) detalleEnPausaHasta = Date.now() + PAUSA_429_MS;
    throw error;
  });
  return respuesta?.producto ?? null;
}
