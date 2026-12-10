import type { Metadata } from "next";
import { getCategories, getProducts } from "@/lib/data";
import { ListaCotizacion, type ProductoResumen } from "./ListaCotizacion";

// El carrito (antes, la lista de cotización) es privado de cada visitante: ni se indexa ni entra
// en el sitemap. Conserva la URL /cotizacion/.
export const metadata: Metadata = {
  title: "Tu carrito",
  robots: { index: false, follow: false },
};

export default async function CotizacionPage() {
  const [{ items }, categorias] = await Promise.all([getProducts({ incluirOcultos: true }), getCategories()]);
  const nombreCategoria = (slugs: string[]) => {
    const suyas = categorias.filter((categoria) => slugs.includes(categoria.slug));
    return (suyas.find((categoria) => categoria.parentSlug !== null) ?? suyas[0])?.name ?? null;
  };

  // incluirOcultos: un producto sin foto no sale en los listados, pero se puede cotizar desde su ficha.
  // Solo lo que la tabla necesita: los datos siguen viniendo de lib/data, no de la lista.
  const productos: ProductoResumen[] = items.map((producto) => ({
    slug: producto.slug,
    name: producto.name,
    path: producto.path,
    categoria: nombreCategoria(producto.categories),
    imagen: producto.images[0] ?? null,
    variaciones: producto.variations.map((variacion) => ({
      id: variacion.id,
      etiqueta: Object.values(variacion.attributes).join(" · "),
    })),
  }));

  return <ListaCotizacion productos={productos} />;
}
