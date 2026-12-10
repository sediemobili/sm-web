"use client";

import Link from "next/link";
import { useConfirmacion } from "@/components/Carrito/Confirmacion";
import { enviarEvento } from "@/lib/analytics";
import { useCotizacion } from "@/lib/cotizacion";

type Props = {
  slug: string;
  nombre: string;
  path: string;
  imagen: string | null;
  categoria: string | null;
  // Con variaciones hay que elegir antes de agregar: el botón lleva a la ficha.
  necesitaOpciones: boolean;
  className: string;
};

// Acción de la tarjeta de producto: agrega una pieza al carrito o, si hay que elegir opción,
// lleva a la ficha. Va encima del enlace de la tarjeta, así no compite con su clic.
export function AgregarTarjeta({ slug, nombre, path, imagen, categoria, necesitaOpciones, className }: Props) {
  const { agregar } = useCotizacion();
  const { mostrar } = useConfirmacion();

  if (necesitaOpciones) {
    return (
      <Link href={path} className={className} aria-label={`Elegir opciones de ${nombre}`}>
        Elegir opciones
      </Link>
    );
  }

  return (
    <button
      type="button"
      className={className}
      aria-label={`Agregar ${nombre} al carrito`}
      onClick={(evento) => {
        agregar({ slug, variacionId: null, cantidad: 1 });
        enviarEvento("add_to_quote", {
          item_id: slug,
          item_name: nombre,
          item_category: categoria,
          variacion: null,
          cantidad: 1,
          ubicacion: "tarjeta",
        });
        mostrar({ nombre, detalle: categoria, imagen, cantidad: 1 }, evento.currentTarget);
      }}
    >
      Agregar al carrito
    </button>
  );
}
