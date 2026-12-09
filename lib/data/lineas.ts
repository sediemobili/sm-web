// Líneas de un producto: la línea de la API ("Línea Air Duo") y las colecciones de WordPress
// ("Air Duo") son la misma idea y se unen por nombre; si existe la colección, mandan su slug y su
// nombre. Es el único criterio del sitio: lo usan las páginas de colección (los repositorios) y el
// filtro Línea de los listados (lib/filtros.ts). Sin dependencias: corre en servidor y navegador.

import type { Collection, Product } from "./types";

// Minúsculas y sin acentos: "Sofá" y "sofa" son el mismo valor.
export const normalizar = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

export const slugDe = (texto: string) =>
  normalizar(texto)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// Para comparar nombres: "Air Duo", "air-duo" y "AirDuo" son la misma línea.
const llave = (texto: string) => normalizar(texto).replace(/[^a-z0-9]/g, "");

export type Linea = { slug: string; etiqueta: string };

export function lineasDe(producto: Product, colecciones: Collection[]): Linea[] {
  const nombres = [
    ...(producto.linea ? [producto.linea.replace(/^l[ií]nea\s+/i, "")] : []),
    ...producto.collections.map((slug) => colecciones.find((coleccion) => coleccion.slug === slug)?.name ?? slug),
  ];
  const lineas = new Map<string, Linea>();
  for (const nombre of nombres) {
    const coleccion = colecciones.find((candidata) => llave(candidata.name) === llave(nombre));
    const linea = coleccion ? { slug: coleccion.slug, etiqueta: coleccion.name } : { slug: slugDe(nombre), etiqueta: nombre.trim() };
    if (linea.slug) lineas.set(linea.slug, linea);
  }
  return [...lineas.values()];
}

// ¿Pertenece el producto a esta colección? Por su colección de WordPress o por su línea de la API.
export const enColeccion = (producto: Product, slug: string, colecciones: Collection[]) =>
  lineasDe(producto, colecciones).some((linea) => linea.slug === slug);
