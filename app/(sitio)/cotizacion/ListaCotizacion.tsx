"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Cantidad } from "@/components/Cantidad/Cantidad";
import { INTERESES } from "@/components/ContactoModal/esquema";
import { useCotizador } from "@/components/Cotizador/contexto";
import { claveProducto, type LineaProducto } from "@/components/Cotizador/tipos";
import { enviarEvento } from "@/lib/analytics";
import { COMERCIO } from "@/lib/comercio";
import { contar, tramoVolumen, useCotizacion } from "@/lib/cotizacion";
import { enviarCotizacion } from "./acciones";
import { irAlCheckout } from "./checkout";
import { estadoInicialCotizacion } from "./estado";
import estilos from "./cotizacion.module.css";
import { sinOptimizar } from "@/lib/imagenes";

export type ProductoResumen = {
  slug: string;
  name: string;
  path: string;
  categoria: string | null;
  imagen: { src: string; alt: string } | null;
  variaciones: { id: number; etiqueta: string }[];
};

// El carrito (antes, la lista de cotización). Dos salidas: "Comprar", al checkout de Shopify (solo
// con NEXT_PUBLIC_COMMERCE_ENABLED=true), y "Solicitar cotización", que pide los datos y manda
// el lead como siempre. La regla de volumen (lib/cotizacion/volumen.ts) decide los avisos.
export function ListaCotizacion({ productos }: { productos: ProductoResumen[] }) {
  const { renglones, quitar, cambiarCantidad, quitado, deshacer, vaciar } = useCotizacion();
  const { abrir: abrirCotizador } = useCotizador();
  const [estado, accion, enviando] = useActionState(enviarCotizacion, estadoInicialCotizacion);
  const [listo, setListo] = useState(false);
  // El formulario de cotización se abre al pedirlo (o si el envío anterior falló).
  const [pidiendo, setPidiendo] = useState(false);
  const tituloFormulario = useRef<HTMLHeadingElement>(null);
  const [errorCompra, setErrorCompra] = useState<string | null>(null);
  const [comprando, iniciarCompra] = useTransition();
  const router = useRouter();

  const porSlug = new Map(productos.map((producto) => [producto.slug, producto]));
  // Un producto que ya no existe (se borró en WordPress) se ignora en la tabla.
  const filas = renglones.flatMap((renglon) => {
    const producto = porSlug.get(renglon.slug);
    if (!producto) return [];
    const variacion = producto.variaciones.find((opcion) => opcion.id === renglon.variacionId);
    return [{ renglon, producto, variacion }];
  });
  const huerfanos = renglones.length - filas.length;
  // El resumen cuenta solo lo que se ve en la tabla (sin los productos que ya no existen).
  const { piezas, productos: distintos } = contar(filas.map(({ renglon }) => renglon));
  const nombreQuitado = quitado ? (porSlug.get(quitado.slug)?.name ?? "el producto") : null;
  const tramo = tramoVolumen(piezas);
  // Con 11 piezas o más no se compra en línea; con la venta apagada, nunca.
  const puedeComprar = COMERCIO && tramo !== "solo-cotizar";
  const formularioVisible = pidiendo || estado.estado === "error";

  // El cotizador arranca con lo que trae el carrito; es una copia, el carrito no cambia.
  const cotizarProyecto = (origen: HTMLElement) => {
    const inicial: LineaProducto[] = filas.map(({ renglon, producto, variacion }) => ({
      tipo: "producto",
      clave: claveProducto(renglon.slug, renglon.variacionId),
      slug: renglon.slug,
      variacionId: renglon.variacionId,
      cantidad: renglon.cantidad,
      nombre: producto.name,
      detalle: variacion?.etiqueta ?? producto.categoria,
      imagen: producto.imagen?.src ?? null,
    }));
    abrirCotizador({ inicial, origen });
  };

  const comprar = () => {
    setErrorCompra(null);
    iniciarCompra(async () => {
      const resultado = await irAlCheckout(filas.map(({ renglon }) => renglon));
      if ("error" in resultado) {
        setErrorCompra(resultado.error);
        return;
      }
      enviarEvento("begin_checkout", { piezas, productos: distintos });
      window.location.assign(resultado.url);
    });
  };

  const pedirCotizacion = () => {
    setPidiendo(true);
    // Tras pintar el formulario, el foco va a su título para que se lea dónde se está.
    requestAnimationFrame(() => tituloFormulario.current?.focus());
  };

  // Aviso para deshacer el último producto quitado.
  const avisoDeshacer = quitado ? (
    <p className={estilos.deshacer} role="status">
      Quitaste {nombreQuitado} de tu carrito.{" "}
      <button type="button" className={estilos.quitar} onClick={deshacer}>
        Deshacer
      </button>
    </p>
  ) : null;

  // La Server Action no puede vaciar el localStorage: se limpia aquí y se navega a /gracias/.
  useEffect(() => {
    if (estado.estado !== "exito" || listo) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- marca el envío como atendido para que el evento y la navegación no se repitan si el efecto vuelve a correr.
    setListo(true);
    enviarEvento("generate_lead", { origen: "cotizacion", interes: estado.interes });
    vaciar();
    router.push("/gracias/");
  }, [estado.estado, estado.interes, listo, vaciar, router]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- si la lista cambia, un envío nuevo vuelve a poder disparar el evento y la navegación.
  useEffect(() => setListo(false), [renglones.length]);

  if (filas.length === 0) {
    return (
      <main className="sm-pagina">
        <h1 className="sm-titulo-pagina">Tu carrito</h1>
        {avisoDeshacer}
        <div className="sm-vacio">
          <p>Todavía no has agregado productos a tu carrito.</p>
          <Link href="/catalogo/" className="sm-boton">
            Ver el catálogo
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="sm-pagina">
      <h1 className="sm-titulo-pagina">Tu carrito</h1>

      <p className={estilos.resumen}>
        <strong>
          {piezas} {piezas === 1 ? "pieza" : "piezas"}
        </strong>{" "}
        · {distintos} {distintos === 1 ? "producto distinto" : "productos distintos"}
      </p>

      {avisoDeshacer}

      {huerfanos > 0 ? (
        <p className={estilos.aviso} role="status">
          {huerfanos === 1
            ? "Quitamos un producto que ya no está disponible."
            : `Quitamos ${huerfanos} productos que ya no están disponibles.`}
        </p>
      ) : null}

      <table className={estilos.tabla}>
        <caption className={estilos.subtitulo}>
          {filas.length} {filas.length === 1 ? "producto" : "productos"} en tu carrito
        </caption>
        <thead>
          <tr>
            <th scope="col">Producto</th>
            <th scope="col">Opción</th>
            <th scope="col">Cantidad</th>
            <th scope="col">
              <span className={estilos.oculto}>Acciones</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {filas.map(({ renglon, producto, variacion }) => (
            <tr key={`${renglon.slug}-${renglon.variacionId ?? "base"}`}>
              <td>
                <Link href={producto.path} className={estilos.producto}>
                  {producto.imagen ? (
                    <Image
                      src={producto.imagen.src}
                      unoptimized={sinOptimizar(producto.imagen.src)}
                      alt={producto.imagen.alt}
                      width={80}
                      height={80}
                      sizes="80px"
                      className={estilos.miniatura}
                    />
                  ) : null}
                  {producto.name}
                </Link>
              </td>
              <td>{variacion?.etiqueta ?? "—"}</td>
              <td>
                {/* Bajar de 1 quita el producto; el aviso de arriba permite deshacerlo. */}
                <Cantidad
                  valor={renglon.cantidad}
                  minimo={0}
                  de={variacion ? `${producto.name} (${variacion.etiqueta})` : producto.name}
                  onCambiar={(cantidad) => cambiarCantidad(renglon.slug, renglon.variacionId, cantidad)}
                />
              </td>
              <td>
                <button
                  type="button"
                  className={estilos.quitar}
                  onClick={() => {
                    quitar(renglon.slug, renglon.variacionId);
                    enviarEvento("remove_from_quote", {
                      item_id: producto.slug,
                      item_name: producto.name,
                      item_category: producto.categoria,
                      variacion: variacion?.etiqueta ?? null,
                    });
                  }}
                >
                  Quitar
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Regla de volumen: de 1 a 3 piezas no hay aviso. */}
      {tramo === "solo-cotizar" && COMERCIO ? (
        <div className={estilos.volumen} data-tramo={tramo} role="status">
          <p className={estilos.volumenTitulo}>Con {piezas} piezas, tu pedido se arma como proyecto</p>
          <p className={estilos.volumenTexto}>
            En cantidades de 11 piezas o más el envío se cotiza aparte, así que la compra en línea llega hasta 10
            piezas. Solicita tu cotización o arma tu proyecto y te respondemos en menos de 24 horas, con precio de volumen.
          </p>
          <button type="button" className="sm-boton" onClick={(evento) => cotizarProyecto(evento.currentTarget)}>
            Cotizar proyecto
          </button>
        </div>
      ) : tramo !== "normal" ? (
        <div className={estilos.volumen} data-tramo={tramo} role="status">
          <p className={estilos.volumenTitulo}>¿Compras por volumen?</p>
          <p className={estilos.volumenTexto}>Consigue un mejor precio armando tu proyecto con nosotros.</p>
          <button
            type="button"
            className="sm-boton sm-boton--secundario"
            onClick={(evento) => cotizarProyecto(evento.currentTarget)}
          >
            Cotizar proyecto
          </button>
        </div>
      ) : null}

      <div className={estilos.acciones}>
        {puedeComprar ? (
          <button type="button" className="sm-boton" onClick={comprar} disabled={comprando} aria-busy={comprando}>
            {comprando ? "Abriendo el pago…" : "Comprar"}
          </button>
        ) : null}
        {!formularioVisible ? (
          <button
            type="button"
            className={puedeComprar ? "sm-boton sm-boton--secundario" : "sm-boton"}
            onClick={pedirCotizacion}
          >
            Solicitar cotización
          </button>
        ) : null}
        <button type="button" className={estilos.quitar} onClick={vaciar}>
          Vaciar carrito
        </button>
      </div>

      {errorCompra ? (
        <p className={estilos.error} role="alert">
          {errorCompra}
        </p>
      ) : null}

      <form
        action={accion}
        className={estilos.formulario}
        noValidate
        aria-busy={enviando}
        hidden={!formularioVisible}
      >
        <input type="hidden" name="renglones" value={JSON.stringify(filas.map(({ renglon }) => renglon))} />

        <h2 ref={tituloFormulario} tabIndex={-1} className={`sm-seccion-titulo ${estilos.formularioTitulo}`}>
          Solicita tu cotización
        </h2>

        <div className={estilos.campos}>
          <Campo nombre="nombre" etiqueta="Nombre *" tipo="text" error={estado.errores.nombre} requerido />
          <Campo nombre="email" etiqueta="Email *" tipo="email" error={estado.errores.email} requerido />
          <Campo nombre="telefono" etiqueta="Teléfono *" tipo="tel" error={estado.errores.telefono} requerido />
          <Campo nombre="empresa" etiqueta="Empresa" tipo="text" error={estado.errores.empresa} />

          <div className={estilos.grupo}>
            <label htmlFor="cotizacion-interes">¿Qué estás buscando?</label>
            <select id="cotizacion-interes" name="interes" defaultValue={INTERESES[0]} className={estilos.campo}>
              {INTERESES.map((interes) => (
                <option key={interes} value={interes}>
                  {interes}
                </option>
              ))}
            </select>
          </div>

          <div className={`${estilos.grupo} ${estilos.ancho}`}>
            <label htmlFor="cotizacion-mensaje">Mensaje</label>
            <textarea id="cotizacion-mensaje" name="mensaje" rows={4} className={estilos.campo} />
          </div>
        </div>

        {estado.estado === "error" && estado.mensaje ? (
          <p className={estilos.error} role="alert">
            {estado.mensaje}
          </p>
        ) : null}

        <div className={estilos.acciones}>
          <button type="submit" className="sm-boton" disabled={enviando}>
            {enviando ? "Enviando…" : "Enviar solicitud de cotización"}
          </button>
        </div>
      </form>
    </main>
  );
}

function Campo({
  nombre,
  etiqueta,
  tipo,
  error,
  requerido,
}: {
  nombre: string;
  etiqueta: string;
  tipo: string;
  error?: string;
  requerido?: boolean;
}) {
  const id = `cotizacion-${nombre}`;
  return (
    <div className={estilos.grupo}>
      <label htmlFor={id}>{etiqueta}</label>
      <input
        id={id}
        name={nombre}
        type={tipo}
        required={requerido}
        className={estilos.campo}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {error ? (
        <p id={`${id}-error`} className={estilos.error}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
