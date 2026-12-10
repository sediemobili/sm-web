"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Cantidad } from "@/components/Cantidad/Cantidad";
import type { ProductoIndice } from "@/components/Header/tipos";
import { enviarEvento } from "@/lib/analytics";
import { normalizar, terminos } from "@/lib/buscar";
import { useCotizacion } from "@/lib/cotizacion";
import { sinOptimizar } from "@/lib/imagenes";
import { enviarProyecto } from "./acciones";
import { useCotizador } from "./contexto";
import { estadoInicialCotizador } from "./estado";
import { claveProducto, MAX_LINEAS, MAX_NECESIDAD, type LineaProducto, type LineaProyecto } from "./tipos";
import estilos from "./Cotizador.module.css";

const MAXIMO_RESULTADOS = 12;

// Ejemplos que se agregan con un toque como necesidad: enseñan qué se puede escribir.
const IDEAS = [
  "10 sillas para sala de juntas",
  "Estaciones de trabajo para 20 personas",
  "Recepción completa",
  "Mobiliario para oficina directiva",
] as const;

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

// Cotizador de proyectos: una ventana tipo app en dos pasos. En "armar" se buscan productos del
// catálogo (con cantidad) o se escriben necesidades sueltas; en "datos" se piden los de contacto
// y se manda. Es un diálogo modal: foco atrapado, Escape nativo y fondo inerte.
export function CotizadorModal({ indice }: { indice: ProductoIndice[] }) {
  const { abierto, desdeCarrito, lineas, setLineas, cerrar } = useCotizador();
  const { piezas: piezasCarrito, vaciar } = useCotizacion();
  const dialogo = useRef<HTMLDialogElement>(null);
  const buscador = useRef<HTMLInputElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const router = useRouter();

  const [paso, setPaso] = useState<"armar" | "datos">("armar");
  const [consulta, setConsulta] = useState("");
  const [necesidad, setNecesidad] = useState("");
  const [anuncio, setAnuncio] = useState("");
  // null: todavía no contestó si vaciar el carrito al enviar.
  const [vaciarCarrito, setVaciarCarrito] = useState<boolean | null>(null);
  const [faltaRespuesta, setFaltaRespuesta] = useState(false);
  const [estado, accion, enviando] = useActionState(enviarProyecto, estadoInicialCotizador);
  const atendido = useRef(false);

  useLayoutEffect(() => {
    const elemento = dialogo.current;
    if (!elemento) return;
    if (abierto && !elemento.open) {
      setPaso("armar");
      setConsulta("");
      elemento.showModal();
      titulo.current?.focus();
    }
    if (!abierto && elemento.open) elemento.close();
  }, [abierto]);

  useEffect(() => {
    document.documentElement.classList.toggle("is-scroll-locked", abierto);
    return () => document.documentElement.classList.remove("is-scroll-locked");
  }, [abierto]);

  // Envío correcto: evento, carrito vaciado solo si lo pidió, borrador limpio y /gracias/.
  useEffect(() => {
    if (estado.estado !== "exito" || atendido.current) return;
    atendido.current = true;
    enviarEvento("generate_lead", { origen: "cotizador-proyecto", interes: "Proyecto Integral" });
    if (vaciarCarrito) vaciar();
    setLineas([]);
    setVaciarCarrito(null);
    cerrar();
    router.push("/gracias/");
  }, [estado, vaciarCarrito, vaciar, setLineas, cerrar, router]);

  const normalizados = useMemo(() => indice.map((producto) => normalizar(producto.nombre)), [indice]);
  const palabras = useMemo(() => terminos(consulta), [consulta]);
  // Cada palabra en el nombre o en las claves (categorías y colecciones); primero lo que está
  // en el nombre.
  const resultados = useMemo(() => {
    if (palabras.length === 0) return [];
    const enNombre: ProductoIndice[] = [];
    const enClaves: ProductoIndice[] = [];
    indice.forEach((producto, i) => {
      if (!palabras.every((palabra) => `${normalizados[i]} ${producto.claves}`.includes(palabra))) return;
      (palabras.every((palabra) => normalizados[i].includes(palabra)) ? enNombre : enClaves).push(producto);
    });
    return [...enNombre, ...enClaves].slice(0, MAXIMO_RESULTADOS);
  }, [palabras, indice, normalizados]);

  const productos = lineas.filter((linea): linea is LineaProducto => linea.tipo === "producto");
  const piezas = productos.reduce((suma, linea) => suma + linea.cantidad, 0);
  const necesidades = lineas.length - productos.length;
  const vacio = lineas.length === 0;
  const lleno = lineas.length >= MAX_LINEAS;

  const cantidadDe = (slug: string) =>
    productos.find((linea) => linea.clave === claveProducto(slug, null))?.cantidad ?? 0;

  const agregarProducto = (producto: ProductoIndice) => {
    const clave = claveProducto(producto.slug, null);
    setLineas((previas) => {
      if (previas.some((linea) => linea.clave === clave)) {
        return previas.map((linea) =>
          linea.clave === clave && linea.tipo === "producto" ? { ...linea, cantidad: linea.cantidad + 1 } : linea,
        );
      }
      if (previas.length >= MAX_LINEAS) return previas;
      const nueva: LineaProducto = {
        tipo: "producto",
        clave,
        slug: producto.slug,
        variacionId: null,
        cantidad: 1,
        nombre: producto.nombre,
        detalle: producto.categoria,
        imagen: producto.imagen,
      };
      return [...previas, nueva];
    });
    setAnuncio(`Agregaste ${producto.nombre} a tu proyecto.`);
  };

  const agregarNecesidad = (texto: string) => {
    const limpio = texto.trim().slice(0, MAX_NECESIDAD);
    if (!limpio || lleno) return;
    setLineas((previas) => [...previas, { tipo: "necesidad", clave: `n:${Date.now()}:${previas.length}`, texto: limpio }]);
    setNecesidad("");
    setAnuncio(`Agregaste "${limpio}" a tu proyecto.`);
  };

  const cambiarCantidad = (clave: string, cantidad: number) =>
    setLineas((previas) =>
      previas.map((linea) => (linea.clave === clave && linea.tipo === "producto" ? { ...linea, cantidad } : linea)),
    );

  const quitar = (linea: LineaProyecto) => {
    setLineas((previas) => previas.filter((previa) => previa.clave !== linea.clave));
    setAnuncio(`Quitaste ${linea.tipo === "producto" ? linea.nombre : `"${linea.texto}"`} de tu proyecto.`);
  };

  const proyecto = JSON.stringify({
    renglones: productos.map(({ slug, variacionId, cantidad }) => ({ slug, variacionId, cantidad })),
    necesidades: lineas.flatMap((linea) => (linea.tipo === "necesidad" ? [linea.texto] : [])),
  });

  const resumen = [
    productos.length ? plural(piezas, "pieza", "piezas") : null,
    necesidades ? plural(necesidades, "necesidad", "necesidades") : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <dialog
      ref={dialogo}
      className={estilos.dialogo}
      aria-labelledby={`${id}-titulo`}
      onClose={cerrar}
      onClick={(evento) => {
        if (evento.target === dialogo.current) dialogo.current?.close();
      }}
    >
      <div className={estilos.app}>
        <header className={estilos.cabecera}>
          {paso === "datos" ? (
            <button type="button" className={estilos.volver} onClick={() => setPaso("armar")}>
              <span aria-hidden="true">←</span> Volver a mi proyecto
            </button>
          ) : null}
          <div className={estilos.cabeceraTexto}>
            <h2 id={`${id}-titulo`} ref={titulo} tabIndex={-1} className={estilos.titulo}>
              {paso === "armar" ? "Arma tu proyecto" : "¿A quién le mandamos la propuesta?"}
            </h2>
            <p className={estilos.entrada}>
              {paso === "armar"
                ? desdeCarrito
                  ? "Partimos de lo que traías en el carrito. Ajusta cantidades, suma productos o escribe lo que necesitas."
                  : "Busca productos del catálogo o escribe lo que necesitas. Te respondemos con una propuesta por volumen."
                : "Te contactamos en menos de 24 horas con tu propuesta."}
            </p>
          </div>
          <button type="button" className={estilos.cerrar} aria-label="Cerrar el cotizador" onClick={() => dialogo.current?.close()}>
            ×
          </button>
        </header>

        <p className="sm-oculto" role="status">
          {anuncio}
        </p>

        {/* Los dos pasos quedan montados: ir y volver no borra lo escrito. */}
        <div className={estilos.cuerpo} hidden={paso !== "armar"}>
          {/* Agregar --------------------------------------------------------- */}
          <section className={estilos.agregar} aria-labelledby={`${id}-agregar`}>
            <h3 id={`${id}-agregar`} className="sm-oculto">
              Agregar a tu proyecto
            </h3>

            <label htmlFor={`${id}-buscar`} className={estilos.etiqueta}>
              Busca en el catálogo
            </label>
            <input
              ref={buscador}
              id={`${id}-buscar`}
              type="search"
              className={estilos.buscar}
              placeholder="Silla ejecutiva, escritorio, Quadri…"
              autoComplete="off"
              value={consulta}
              onChange={(evento) => setConsulta(evento.target.value)}
            />

            {palabras.length > 0 ? (
              resultados.length > 0 ? (
                <ul className={estilos.resultados} aria-label="Resultados">
                  {resultados.map((producto) => {
                    const enProyecto = cantidadDe(producto.slug);
                    return (
                      <li key={producto.slug}>
                        <button
                          type="button"
                          className={estilos.resultado}
                          onClick={() => agregarProducto(producto)}
                          aria-label={`Agregar ${producto.nombre}${enProyecto ? ` (ya llevas ${enProyecto})` : ""}`}
                          disabled={lleno && !enProyecto}
                        >
                          <span className={estilos.resultadoFoto}>
                            {producto.imagen ? (
                              <Image
                                src={producto.imagen}
                                unoptimized={sinOptimizar(producto.imagen)}
                                alt=""
                                fill
                                sizes="(max-width: 767px) 45vw, 160px"
                              />
                            ) : null}
                            {enProyecto ? (
                              <span className={estilos.marca} aria-hidden="true">
                                {enProyecto}
                              </span>
                            ) : null}
                          </span>
                          <span className={estilos.resultadoNombre}>{producto.nombre}</span>
                          {producto.categoria ? (
                            <span className={estilos.resultadoCategoria}>{producto.categoria}</span>
                          ) : null}
                          <span className={estilos.resultadoAgregar} aria-hidden="true">
                            + Agregar
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className={estilos.nada}>
                  No encontramos “{consulta.trim()}” en el catálogo. Escríbelo abajo como necesidad y lo cotizamos igual.
                </p>
              )
            ) : null}

            <form
              className={estilos.necesidad}
              onSubmit={(evento) => {
                evento.preventDefault();
                agregarNecesidad(necesidad);
              }}
            >
              <label htmlFor={`${id}-necesidad`} className={estilos.etiqueta}>
                ¿No lo encuentras? Escribe lo que necesitas
              </label>
              <div className={estilos.necesidadFila}>
                <input
                  id={`${id}-necesidad`}
                  type="text"
                  className={estilos.buscar}
                  placeholder="Ej. 10 sillas para sala de juntas"
                  maxLength={MAX_NECESIDAD}
                  value={necesidad}
                  onChange={(evento) => setNecesidad(evento.target.value)}
                />
                <button type="submit" className="sm-boton" disabled={!necesidad.trim() || lleno}>
                  Agregar
                </button>
              </div>
            </form>

            {palabras.length === 0 ? (
              <div className={estilos.ideas}>
                <p className={estilos.etiqueta} id={`${id}-ideas`}>
                  Ideas para empezar
                </p>
                <ul className="sm-chips" aria-labelledby={`${id}-ideas`}>
                  {IDEAS.map((idea) => (
                    <li key={idea}>
                      <button type="button" className="sm-chip" onClick={() => agregarNecesidad(idea)} disabled={lleno}>
                        + {idea}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          {/* Tu proyecto ----------------------------------------------------- */}
          <section className={estilos.proyecto} aria-labelledby={`${id}-proyecto`}>
            <h3 id={`${id}-proyecto`} className={estilos.proyectoTitulo}>
              Tu proyecto
              {resumen ? <span className={estilos.proyectoResumen}>{resumen}</span> : null}
            </h3>

            {vacio ? (
              <p className={estilos.vacio}>Aún no hay nada. Busca productos o escribe lo que necesitas para empezar.</p>
            ) : (
              <ul className={estilos.lineas}>
                {lineas.map((linea) => (
                  <li key={linea.clave} className={estilos.linea} data-tipo={linea.tipo}>
                    {linea.tipo === "producto" ? (
                      <>
                        <span className={estilos.lineaFoto}>
                          {linea.imagen ? (
                            <Image
                              src={linea.imagen}
                              unoptimized={sinOptimizar(linea.imagen)}
                              alt=""
                              width={56}
                              height={56}
                              sizes="56px"
                            />
                          ) : null}
                        </span>
                        <span className={estilos.lineaTexto}>
                          <span className={estilos.lineaNombre}>{linea.nombre}</span>
                          {linea.detalle ? <span className={estilos.lineaDetalle}>{linea.detalle}</span> : null}
                        </span>
                        <Cantidad
                          valor={linea.cantidad}
                          de={linea.nombre}
                          onCambiar={(cantidad) => cambiarCantidad(linea.clave, cantidad)}
                        />
                      </>
                    ) : (
                      <>
                        <span className={estilos.lineaFoto} aria-hidden="true">
                          ✎
                        </span>
                        <span className={estilos.lineaTexto}>
                          <span className={estilos.lineaNombre}>{linea.texto}</span>
                          <span className={estilos.lineaDetalle}>Necesidad</span>
                        </span>
                      </>
                    )}
                    <button
                      type="button"
                      className={estilos.quitar}
                      aria-label={`Quitar ${linea.tipo === "producto" ? linea.nombre : linea.texto}`}
                      onClick={() => quitar(linea)}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <footer className={estilos.barra}>
            <p className={estilos.barraResumen}>{resumen || "Tu proyecto está vacío"}</p>
            <button
              type="button"
              className="sm-boton"
              disabled={vacio}
              onClick={() => {
                setPaso("datos");
                setFaltaRespuesta(false);
              }}
            >
              Continuar
            </button>
          </footer>
        </div>

        <form
          hidden={paso !== "datos"}
          action={accion}
          noValidate
          aria-busy={enviando}
          className={estilos.datos}
          onSubmit={(evento) => {
            // Antes de mandar, si hay carrito, tiene que decir si se vacía.
            if (piezasCarrito > 0 && vaciarCarrito === null) {
              evento.preventDefault();
              setFaltaRespuesta(true);
              return;
            }
            atendido.current = false;
          }}
        >
          <input type="hidden" name="proyecto" value={proyecto} />
          <p className={estilos.datosResumen}>
            Tu proyecto: <strong>{resumen}</strong>
          </p>

          <div className={estilos.campos}>
            <Campo id={id} nombre="nombre" etiqueta="Nombre *" tipo="text" autoComplete="name" error={estado.errores.nombre} />
            <Campo id={id} nombre="email" etiqueta="Email *" tipo="email" autoComplete="email" error={estado.errores.email} />
            <Campo id={id} nombre="telefono" etiqueta="Teléfono *" tipo="tel" autoComplete="tel" error={estado.errores.telefono} />
            <Campo id={id} nombre="empresa" etiqueta="Empresa" tipo="text" autoComplete="organization" error={estado.errores.empresa} />
            <div className={`${estilos.grupo} ${estilos.ancho}`}>
              <label htmlFor={`${id}-mensaje`} className={estilos.etiqueta}>
                ¿Algo más que debamos saber? Ciudad, fechas, medidas…
              </label>
              <textarea id={`${id}-mensaje`} name="mensaje" rows={3} className={estilos.campo} />
            </div>
          </div>

          {piezasCarrito > 0 ? (
            <fieldset
              className={estilos.pregunta}
              aria-describedby={faltaRespuesta ? `${id}-falta` : undefined}
            >
              <legend className={estilos.etiqueta}>
                Tu carrito tiene {plural(piezasCarrito, "pieza", "piezas")}. ¿Lo vaciamos al enviar la cotización?
              </legend>
              <div className={estilos.opciones}>
                <label className={estilos.opcion} data-activa={vaciarCarrito === true}>
                  <input
                    type="radio"
                    name={`${id}-vaciar`}
                    checked={vaciarCarrito === true}
                    onChange={() => {
                      setVaciarCarrito(true);
                      setFaltaRespuesta(false);
                    }}
                  />
                  Sí, vaciar mi carrito
                </label>
                <label className={estilos.opcion} data-activa={vaciarCarrito === false}>
                  <input
                    type="radio"
                    name={`${id}-vaciar`}
                    checked={vaciarCarrito === false}
                    onChange={() => {
                      setVaciarCarrito(false);
                      setFaltaRespuesta(false);
                    }}
                  />
                  No, conservarlo
                </label>
              </div>
              {faltaRespuesta ? (
                <p id={`${id}-falta`} className={estilos.error} role="alert">
                  Elige si vaciamos tu carrito.
                </p>
              ) : null}
            </fieldset>
          ) : null}

          {estado.estado === "error" && estado.mensaje ? (
            <p className={estilos.error} role="alert">
              {estado.mensaje}
            </p>
          ) : null}

          <div className={estilos.barra}>
            <p className={estilos.barraResumen}>{resumen}</p>
            <button type="submit" className="sm-boton" disabled={enviando}>
              {enviando ? "Enviando…" : "Enviar cotización"}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

function Campo({
  id,
  nombre,
  etiqueta,
  tipo,
  autoComplete,
  error,
}: {
  id: string;
  nombre: string;
  etiqueta: string;
  tipo: string;
  autoComplete: string;
  error?: string;
}) {
  const campo = `${id}-${nombre}`;
  return (
    <div className={estilos.grupo}>
      <label htmlFor={campo} className={estilos.etiqueta}>
        {etiqueta}
      </label>
      <input
        id={campo}
        name={nombre}
        type={tipo}
        autoComplete={autoComplete}
        className={estilos.campo}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${campo}-error` : undefined}
      />
      {error ? (
        <p id={`${campo}-error`} className={estilos.error}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
