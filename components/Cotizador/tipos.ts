// Una línea del proyecto: un producto del catálogo con su cantidad, o una necesidad escrita a
// mano ("10 sillas para sala de juntas"). Los productos llevan lo necesario para pintarlos, así
// el cotizador no depende de que el producto salga en el índice del buscador.
export type LineaProducto = {
  tipo: "producto";
  clave: string;
  slug: string;
  variacionId: number | null;
  cantidad: number;
  nombre: string;
  detalle: string | null;
  imagen: string | null;
};

export type LineaNecesidad = { tipo: "necesidad"; clave: string; texto: string };

export type LineaProyecto = LineaProducto | LineaNecesidad;

export const claveProducto = (slug: string, variacionId: number | null) => `p:${slug}:${variacionId ?? "base"}`;

// Límites que comparten el cliente y la acción del servidor.
export const MAX_NECESIDAD = 200;
export const MAX_LINEAS = 100;
