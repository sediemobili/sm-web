// Repositorio sobre la API de catálogo de Sedie. Se elige con DATA_SOURCE=sedie-api.
// Los productos salen de la API; lo que la API no expone (colecciones, procedencias, categorías,
// posts y páginas) sigue viniendo del JSON de WordPress, igual que en el repositorio json.
//
// Publicados: los de la API y, además, los de WordPress sin pareja en ella, servidos del JSON y
// marcados con origen "wordpress". Un producto sin foto no sale en listados ni carruseles, pero
// su ficha existe: en cuanto Sedie le cargue la foto, aparece solo.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { cacheLife } from "next/cache";
import { jsonRepository } from "../json";
import { loadCategories, loadCollections, loadProducts } from "../json/load";
import { enColeccion } from "../lineas";
import type { Category, DataRepository, Product, ProductPage, ProductQuery } from "../types";
import { detalleProducto, listarProductos, type ProductoApi } from "./cliente";
import { aProducto, asignarSlugs, descripcionesGenericas, type Equivalencia } from "./mapeo";

async function cargarEquivalencias(): Promise<Equivalencia[]> {
  "use cache";
  cacheLife("max");
  const ruta = path.join(process.cwd(), "data", "api", "equivalencias-slug.json");
  return JSON.parse(await readFile(ruta, "utf8")) as Equivalencia[];
}

type Entrada = { producto: Product; apiSlug: string | null; generica: boolean; wp: Product | null };

// Último recurso si la API falla y la caché remota no tiene ningún listado guardado (recién
// desplegado, por ejemplo): la copia que guarda pnpm sync:catalogo en el repositorio. Sin el
// detalle (galería y documentos), para que se trate igual que el listado de la API.
async function listadoDeRespaldo(): Promise<ProductoApi[]> {
  const ruta = path.join(process.cwd(), "data", "api", "productos.json");
  const productos = JSON.parse(await readFile(ruta, "utf8")) as (ProductoApi & Record<string, unknown>)[];
  return productos.map(({ galeria: _g, documentos: _d, errorDetalle: _e, ...listado }) => listado);
}

// El listado de la API (caché remota) o, si falla sin nada guardado, el de respaldo. Con el de
// respaldo, este catálogo solo se guarda unos minutos, para volver a intentar pronto.
// Limitación conocida: Next da por fallido el render en el que una caché anidada lanza un error,
// aunque aquí se atrape. La petición que se encuentra la API caída sin listado guardado da 500;
// las siguientes de esa instancia, durante esos minutos, salen con el respaldo.
async function listadoApi(): Promise<{ productos: ProductoApi[]; respaldo: boolean }> {
  try {
    return { productos: await listarProductos(), respaldo: false };
  } catch (error) {
    console.error("[sedie-api] sin listado de la API ni en caché; se sirve la copia de data/api/productos.json", error);
    return { productos: await listadoDeRespaldo(), respaldo: true };
  }
}

// El catálogo entero, en el orden del sitio actual: primero los productos que ya existían en
// WordPress, en su orden, y detrás los nuevos de la API. Se recalcula cuando cambia el listado.
async function catalogo(): Promise<Entrada[]> {
  "use cache";
  const [{ productos: api, respaldo }, wp, equivalencias, categorias] = await Promise.all([
    listadoApi(),
    loadProducts(),
    cargarEquivalencias(),
    loadCategories(),
  ]);
  // Una sola llamada a cacheLife por invocación (regla de Next).
  if (respaldo) cacheLife("minutes");
  else cacheLife("hours");

  const enApi = new Set(api.map((p) => p.slug));
  // Solo cuentan las equivalencias cuyo producto sigue en la API.
  const wpPorApiSlug = new Map(
    equivalencias
      .filter((e) => e.estado === "inequivoco" && e.apiSlug && enApi.has(e.apiSlug))
      .map((e) => [e.apiSlug!, e.wpSlug]),
  );
  const apiPorWpSlug = new Map([...wpPorApiSlug].map(([apiSlug, wpSlug]) => [wpSlug, apiSlug]));
  const slugs = asignarSlugs(api, wpPorApiSlug, wp.map((p) => p.slug));
  const genericas = descripcionesGenericas(api);
  const wpPorSlug = new Map(wp.map((p) => [p.slug, p]));
  const apiPorSlug = new Map(api.map((p) => [p.slug, p]));

  const desdeApi = (apiSlug: string): Entrada => {
    const producto = apiPorSlug.get(apiSlug)!;
    const equivalente = wpPorSlug.get(wpPorApiSlug.get(apiSlug) ?? "") ?? null;
    const generica = genericas.has(apiSlug);
    return {
      producto: aProducto(producto, { slug: slugs.get(apiSlug)!.slug, wp: equivalente, generica, categorias }),
      apiSlug,
      generica,
      wp: equivalente,
    };
  };

  const deWordpress = wp.map((producto): Entrada => {
    const apiSlug = apiPorWpSlug.get(producto.slug);
    return apiSlug ? desdeApi(apiSlug) : { producto, apiSlug: null, generica: false, wp: producto };
  });
  const nuevos = api.filter((p) => !wpPorApiSlug.has(p.slug)).map((p) => desdeApi(p.slug));
  return [...deWordpress, ...nuevos];
}

const visible = (producto: Product) => producto.images.length > 0;

// Las madres incluyen a sus hijas, como en el repositorio json.
function conDescendientes(categorias: Category[], slug: string) {
  const slugs = new Set([slug]);
  for (let added = true; added; ) {
    added = false;
    for (const categoria of categorias) {
      if (categoria.parentSlug && slugs.has(categoria.parentSlug) && !slugs.has(categoria.slug)) {
        slugs.add(categoria.slug);
        added = true;
      }
    }
  }
  return slugs;
}

async function getProducts(query: ProductQuery = {}): Promise<ProductPage> {
  const { category, collection, procedencia, limit, offset = 0, incluirOcultos = false } = query;
  const [entradas, categorias, colecciones] = await Promise.all([catalogo(), loadCategories(), loadCollections()]);
  const deCategoria = category ? conDescendientes(categorias, category) : null;
  const filtrados = entradas
    .map((entrada) => entrada.producto)
    .filter(
      (producto) =>
        (incluirOcultos || visible(producto)) &&
        (!deCategoria || producto.categories.some((slug) => deCategoria.has(slug))) &&
        // Mismo criterio que el filtro Línea: colección de WordPress o línea de la API.
        (!collection || enColeccion(producto, collection, colecciones)) &&
        (!procedencia || producto.procedencia === procedencia),
    );
  return {
    items: filtrados.slice(offset, limit === undefined ? undefined : offset + limit),
    total: filtrados.length,
  };
}

// La ficha suma al producto del listado la galería y los documentos del detalle. Si el detalle
// falla o ya no existe, la ficha sigue con lo del listado.
async function getProductBySlug(slug: string): Promise<Product | null> {
  const entrada = (await catalogo()).find((e) => e.producto.slug === slug);
  if (!entrada) return null;
  if (!entrada.apiSlug) return entrada.producto;
  const detalle = await detalleProducto(entrada.apiSlug).catch((error: unknown) => {
    console.error(`[sedie-api] sin detalle para ${entrada.apiSlug}`, error);
    return null;
  });
  if (!detalle) return entrada.producto;
  return aProducto(detalle, {
    slug,
    wp: entrada.wp,
    generica: entrada.generica,
    categorias: await loadCategories(),
  });
}

// Slug de la API → slug con que el sitio publica el producto (/product/[slug]/). Lo usa la
// sincronización con Shopify para que el handle sea el mismo. Sale del catálogo en caché.
export async function slugsDelSitio(): Promise<Map<string, string>> {
  const entradas = await catalogo();
  return new Map(
    entradas.filter((entrada) => entrada.apiSlug).map((entrada) => [entrada.apiSlug!, entrada.producto.slug]),
  );
}

export const sedieApiRepository: DataRepository = {
  ...jsonRepository,
  getProducts,
  getProductBySlug,
  getProductsByCategory: async (slug) => (await getProducts({ category: slug })).items,
  getProductsByCollection: async (slug) => (await getProducts({ collection: slug })).items,
};
