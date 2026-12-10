import Image from "next/image";
import Link from "next/link";
import type { Product } from "@/lib/data";
import { AgregarTarjeta } from "./AgregarTarjeta";
import estilos from "./TarjetaProducto.module.css";
import { sinOptimizar } from "@/lib/imagenes";

type Props = {
  producto: Product;
  categoria: string | null;
  // Ancho real de la zona de imagen en cada contexto (carrusel, rejilla…).
  sizes: string;
  // Hueco previsto para cuando haya venta en línea: sin precio no se pinta nada.
  precio?: string | null;
};

// Italiano por su procedencia (WordPress) o porque la API lo clasifica como "Mobiliario italiano".
function esItaliano(producto: Product) {
  const tipo = producto.tipo?.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
  return producto.procedencia === "italiano" || tipo === "mobiliario italiano";
}

// Hueco de la tarjeta mientras carga la rejilla: mismas clases de zona y cuerpo, así mide igual.
export function TarjetaProductoEsqueleto() {
  return (
    <div className={estilos.esqueleto}>
      <span className={estilos.imagenZona} />
      <span className={estilos.cuerpo}>
        <span className={`${estilos.nombre} ${estilos.barra}`} />
        <span className={`${estilos.categoria} ${estilos.barra}`} />
        <span className={`${estilos.accion} ${estilos.barra}`} />
      </span>
    </div>
  );
}

// Tarjeta de producto única del sitio. El enlace es el nombre, pero cubre toda la tarjeta (su
// ::after se extiende sobre ella): un clic en cualquier parte lleva a la ficha. El botón de
// agregar va por encima de esa capa, así cada clic hace una sola cosa y no hay un botón dentro
// de un enlace. En el DOM el nombre va antes que la categoría; la rejilla del cuerpo los coloca.
export function TarjetaProducto({ producto, categoria, sizes, precio = null }: Props) {
  const imagen = producto.images[0];

  return (
    <article className={estilos.tarjeta}>
      <span className={estilos.imagenZona}>
        {imagen ? <Image src={imagen.src} unoptimized={sinOptimizar(imagen.src)} alt="" fill sizes={sizes} className={estilos.imagen} /> : null}
        {esItaliano(producto) ? <span className={estilos.etiqueta}>Diseño italiano</span> : null}
      </span>
      <span className={estilos.cuerpo}>
        <Link href={producto.path} className={`${estilos.nombre} ${estilos.enlace}`}>
          {producto.name}
        </Link>
        <span className={estilos.categoria}>{categoria}</span>
        {precio ? <span className={estilos.precio}>{precio}</span> : null}
        <span className={estilos.flecha} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" focusable="false">
            <path d="M7 17 17 7M9 7h8v8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <AgregarTarjeta
          slug={producto.slug}
          nombre={producto.name}
          path={producto.path}
          imagen={imagen?.src ?? null}
          categoria={categoria}
          necesitaOpciones={producto.variations.length > 0}
          className={estilos.accion}
        />
      </span>
    </article>
  );
}
