import Link from "next/link";
import { VistaListado } from "@/components/Analytics/VistaListado";
import { Filtros } from "@/components/filtros/Filtros";
import { Paginacion } from "@/components/filtros/Paginacion";
import { TarjetaProducto } from "@/components/Producto/TarjetaProducto";
import { JsonLd } from "@/components/Seo/JsonLd";
import {
  getCategories,
  getCollections,
  getProducts,
  getProductsByCategory,
  getProductsByCollection,
} from "@/lib/data";
import { buscarProductos, terminos } from "@/lib/buscar";
import { CLAVES_LISTA, construirUrl, filtrar, leerFiltros, POR_PAGINA, sinFiltros } from "@/lib/filtros";
import { listaItems } from "@/lib/jsonld";
import estilos from "./listado.module.css";

// Ancho medido de la columna de la rejilla: ~165px en móvil, hasta 390px en tablet y
// entre 243 y 297px en escritorio.
const TAMANO_REJILLA = "(max-width: 767px) 45vw, (max-width: 1023px) 400px, 300px";

export type Ambito =
  | { tipo: "catalogo" }
  | { tipo: "busqueda"; q: string }
  | { tipo: "categoria"; slug: string }
  | { tipo: "coleccion"; slug: string }
  | { tipo: "procedencia"; slug: string };

async function productosDe(ambito: Ambito) {
  if (ambito.tipo === "busqueda") {
    const [{ items }, categorias, colecciones] = await Promise.all([
      getProducts(),
      getCategories(),
      getCollections(),
    ]);
    return buscarProductos(items, terminos(ambito.q), categorias, colecciones);
  }
  if (ambito.tipo === "categoria") return getProductsByCategory(ambito.slug);
  if (ambito.tipo === "coleccion") return getProductsByCollection(ambito.slug);
  if (ambito.tipo === "procedencia") return (await getProducts({ procedencia: ambito.slug })).items;
  return (await getProducts()).items;
}

// Parte dinámica de los listados: depende de los filtros de la URL, así que va dentro
// del <Suspense> de cada página y se resuelve por petición.
export async function ListadoFiltrado({
  base,
  nombre,
  ambito,
  searchParams,
  vacio,
}: {
  base: string;
  nombre: string;
  ambito: Ambito;
  // Mensaje del estado vacío cuando el listado no es un filtro, sino una búsqueda.
  vacio?: React.ReactNode;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const pedidos = leerFiltros(await searchParams);
  const [delAmbito, categorias, colecciones] = await Promise.all([
    productosDe(ambito),
    getCategories(),
    getCollections(),
  ]);

  // El grupo "Categoría" solo donde se mezclan todas: catálogo y búsqueda.
  const mezclaCategorias = ambito.tipo === "catalogo" || ambito.tipo === "busqueda";
  const claves = CLAVES_LISTA.filter((clave) => clave !== "categoria" || mezclaCategorias);
  const { productos, filtros, grupos, precio, activos } = filtrar(
    delAmbito,
    pedidos,
    { categorias, colecciones },
    claves,
  );
  const paginas = Math.max(1, Math.ceil(productos.length / POR_PAGINA));
  const pagina = Math.min(filtros.pagina, paginas);
  const visibles = productos.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);

  const nombreCategoria = (slugs: string[]) => {
    const suyas = categorias.filter((categoria) => slugs.includes(categoria.slug));
    return (suyas.find((categoria) => categoria.parentSlug !== null) ?? suyas[0])?.name ?? null;
  };

  return (
    <div className={estilos.contenido}>
      <VistaListado nombre={nombre} total={productos.length} />
      <JsonLd datos={listaItems(nombre, visibles)} />

      {/* Sin ningún grupo que mostrar (ni precio), no hay panel: nunca un panel vacío. */}
      {grupos.length > 0 || precio ? (
        <Filtros base={base} filtros={filtros} grupos={grupos} precio={precio} total={productos.length} />
      ) : null}

      <div className={estilos.resultado}>
        {delAmbito.length > 0 ? (
          <div className={estilos.barra}>
            <p className={estilos.total}>
              {productos.length} {productos.length === 1 ? "resultado" : "resultados"}
            </p>
            {activos.length > 0 ? (
              <ul className={`sm-chips ${estilos.activos}`} aria-label="Filtros activos">
                {activos.map((activo) => (
                  <li key={activo.etiqueta}>
                    <Link
                      href={construirUrl(base, activo.filtros)}
                      scroll={false}
                      className={`sm-chip ${estilos.activo}`}
                      aria-label={`Quitar filtro: ${activo.etiqueta}`}
                    >
                      {activo.etiqueta}
                      <span aria-hidden="true">×</span>
                    </Link>
                  </li>
                ))}
                <li>
                  <Link href={construirUrl(base, sinFiltros())} scroll={false} className={estilos.limpiar}>
                    Limpiar todo
                  </Link>
                </li>
              </ul>
            ) : null}
          </div>
        ) : null}

        {visibles.length > 0 ? (
          <>
            <ul className={estilos.rejilla}>
              {visibles.map((producto) => {
                const categoria = nombreCategoria(producto.categories);
                return (
                  <li key={producto.slug}>
                    <TarjetaProducto producto={producto} categoria={categoria} sizes={TAMANO_REJILLA} />
                  </li>
                );
              })}
            </ul>

            <Paginacion base={base} filtros={filtros} paginas={paginas} />
          </>
        ) : (
          (vacio ?? (
            <div className="sm-vacio">
              <p>Ningún producto coincide con estos filtros.</p>
              <Link href={construirUrl(base, sinFiltros())} className="sm-boton">
                Limpiar filtros
              </Link>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
