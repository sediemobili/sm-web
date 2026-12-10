"use client";

import { useRef, useState } from "react";
import { Cantidad } from "@/components/Cantidad/Cantidad";
import { useConfirmacion } from "@/components/Carrito/Confirmacion";
import { BotonContacto } from "@/components/ContactoModal/BotonContacto";
import { enviarEvento } from "@/lib/analytics";
import { useCotizacion } from "@/lib/cotizacion";
import type { Product } from "@/lib/data";
import estilos from "./Producto.module.css";

// Variaciones, cantidad y "Agregar al carrito". Agregar funciona siempre, con o sin venta en
// línea; la confirmación es el panel compartido con las tarjetas (components/Carrito).
export function PanelCompra({ producto, categoria }: { producto: Product; categoria: string | null }) {
  const [variacion, setVariacion] = useState<number | null>(null);
  const [cantidad, setCantidad] = useState(1);
  // Solo avisa de lo que falta (elegir opción); el éxito lo confirma el panel.
  const [aviso, setAviso] = useState<{ tipo: "falta"; texto: string } | null>(null);
  const { agregar } = useCotizacion();
  const { mostrar } = useConfirmacion();
  const grupo = useRef<HTMLFieldSetElement>(null);

  const atributo = producto.attributes[0];
  const necesitaVariacion = producto.variations.length > 0;

  const agregarAlCarrito = (boton: HTMLButtonElement) => {
    if (necesitaVariacion && variacion === null) {
      setAviso({
        tipo: "falta",
        texto: `Elige una opción de ${atributo?.name ?? "variación"} antes de agregarla al carrito.`,
      });
      grupo.current?.querySelector("input")?.focus();
      return;
    }
    const elegida = producto.variations.find((variante) => variante.id === variacion);
    const etiqueta = elegida ? Object.values(elegida.attributes).join(" · ") || null : null;
    // Si ya está en el carrito, lib/cotizacion suma la cantidad en lugar de duplicar el renglón.
    agregar({ slug: producto.slug, variacionId: variacion, cantidad });
    enviarEvento("add_to_quote", {
      item_id: producto.slug,
      item_name: producto.name,
      item_category: categoria,
      variacion: elegida ? (Object.values(elegida.attributes)[0] ?? null) : null,
      cantidad,
      ubicacion: "ficha",
    });
    setAviso(null);
    mostrar(
      { nombre: producto.name, detalle: etiqueta ?? categoria, imagen: producto.images[0]?.src ?? null, cantidad },
      boton,
    );
  };

  return (
    <>
      {necesitaVariacion && atributo ? (
        <fieldset ref={grupo} className={estilos.variaciones}>
          <legend className={estilos.variacionesEtiqueta}>{atributo.name}</legend>
          <div className={estilos.opciones}>
            {producto.variations.map((variante) => {
              const valor = Object.values(variante.attributes)[0] ?? `Opción ${variante.id}`;
              return (
                <label key={variante.id} className={estilos.opcion} data-activa={variacion === variante.id}>
                  <input
                    type="radio"
                    name="variacion"
                    value={variante.id}
                    checked={variacion === variante.id}
                    className={estilos.opcionRadio}
                    onChange={() => {
                      setVariacion(variante.id);
                      setAviso(null);
                    }}
                  />
                  {valor}
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : null}

      <p className={estilos.nota}>Configúrala según tu proyecto. Medidas, colores y acabados personalizables.</p>

      <div className={estilos.acciones}>
        <Cantidad valor={cantidad} de={producto.name} onCambiar={setCantidad} />
        <button type="button" className={estilos.boton} onClick={(evento) => agregarAlCarrito(evento.currentTarget)}>
          Agregar al carrito
        </button>
        <BotonContacto className={`${estilos.boton} ${estilos.botonSecundario}`} />
      </div>

      {aviso ? (
        <p className={estilos.aviso} data-tipo={aviso.tipo} role="status">
          {aviso.texto}
        </p>
      ) : null}
    </>
  );
}
