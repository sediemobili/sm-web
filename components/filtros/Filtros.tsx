"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useOptimistic, useRef, useState, useTransition } from "react";
import {
  alternar,
  conPrecio,
  construirUrl,
  cuantosActivos,
  parametrosDeBase,
  type ClaveLista,
  type Filtros as FiltrosActivos,
  type Grupo,
  type RangoPrecio,
} from "@/lib/filtros";
import estilos from "./filtros.module.css";

type Props = {
  // Ruta sobre la que se construyen las URL: la del listado, sin filtros.
  base: string;
  filtros: FiltrosActivos;
  grupos: Grupo[];
  precio: RangoPrecio | null;
  total: number;
};

// Panel "Filtrar" de todos los listados de producto. Es un formulario GET con casillas reales:
// sin JavaScript se aplica con su botón; con JavaScript cada casilla navega al momento y los
// números se recalculan en el servidor.
//
// El panel se pinta una sola vez y en un solo sitio. Normalmente vive en un <aside>, la columna
// lateral de escritorio. En celular el <aside> se oculta y el botón "Filtrar" pasa el panel a un
// <dialog> modal, la hoja que sube desde abajo; al cerrarla ("Ver N resultados", la x o Escape)
// vuelve al <aside>. El <dialog> solo tiene contenido mientras está abierto.
export function Filtros({ base, filtros, grupos, precio, total }: Props) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  // La casilla cambia al instante, sin esperar a que llegue el listado nuevo.
  const [vistos, verOptimista] = useOptimistic(filtros);
  const hoja = useRef<HTMLDialogElement>(null);
  const [enHoja, setEnHoja] = useState(false);
  const tituloId = useId();
  const activos = cuantosActivos(vistos);

  const ir = (siguientes: FiltrosActivos) =>
    iniciar(() => {
      verOptimista(siguientes);
      router.push(construirUrl(base, siguientes), { scroll: false });
    });

  // La hoja se abre cuando el panel ya está dentro del <dialog>, para que showModal() lleve el
  // foco a su contenido. Con ella abierta, el fondo no se desplaza.
  useEffect(() => {
    const dialogo = hoja.current;
    if (!enHoja || !dialogo) return;
    dialogo.showModal();
    document.documentElement.classList.add("is-scroll-locked");
    const alCerrar = () => setEnHoja(false);
    dialogo.addEventListener("close", alCerrar);
    return () => {
      dialogo.removeEventListener("close", alCerrar);
      document.documentElement.classList.remove("is-scroll-locked");
    };
  }, [enHoja]);

  const cerrar = () => hoja.current?.close();

  // Solo lo usa el rango de precio: las casillas navegan solas.
  const aplicarPrecio = (evento: React.FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    const numero = (nombre: string) => {
      const valor = String(datos.get(nombre) ?? "").trim();
      return valor === "" || !Number.isFinite(Number(valor)) ? null : Number(valor);
    };
    ir(conPrecio(vistos, { min: numero("precio_min"), max: numero("precio_max") }));
  };

  const panel = (
    <form method="get" action={base.split("?")[0]} className={estilos.panel} onSubmit={aplicarPrecio}>
      {parametrosDeBase(base).map(([nombre, valor]) => (
        <input key={nombre} type="hidden" name={nombre} value={valor} />
      ))}
      <div className={estilos.cabecera}>
        <h2 id={tituloId} className={estilos.titulo}>
          Filtrar
        </h2>
        <button type="button" className={estilos.cerrar} aria-label="Cerrar filtros" onClick={cerrar}>
          <span aria-hidden="true">×</span>
        </button>
      </div>

      {grupos.map((grupo) => (
        <details key={grupo.clave} className={estilos.grupo} open>
          <summary className={estilos.grupoTitulo}>{grupo.titulo}</summary>
          <ul className={estilos.opciones}>
            {grupo.opciones.map((opcion) => (
              <li key={opcion.slug}>
                <label className={estilos.opcion}>
                  <input
                    type="checkbox"
                    name={grupo.clave}
                    value={opcion.slug}
                    checked={vistos.listas[grupo.clave as ClaveLista].includes(opcion.slug)}
                    onChange={() => ir(alternar(vistos, grupo.clave, opcion.slug))}
                    className={estilos.casilla}
                  />
                  <span>
                    {opcion.etiqueta} <span className={estilos.cantidad}>({opcion.cantidad})</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </details>
      ))}

      {/* Precio: aparece solo cuando algún producto del listado tiene precio. */}
      {precio ? (
        <details className={estilos.grupo} open>
          <summary className={estilos.grupoTitulo}>Precio</summary>
          <div className={estilos.rango}>
            <label className={estilos.campoRango}>
              Mínimo
              <input
                type="number"
                name="precio_min"
                min={precio.min}
                max={precio.max}
                placeholder={String(precio.min)}
                defaultValue={vistos.precio.min ?? ""}
                className={estilos.campo}
              />
            </label>
            <label className={estilos.campoRango}>
              Máximo
              <input
                type="number"
                name="precio_max"
                min={precio.min}
                max={precio.max}
                placeholder={String(precio.max)}
                defaultValue={vistos.precio.max ?? ""}
                className={estilos.campo}
              />
            </label>
            <button type="submit" className="sm-boton sm-boton--secundario">
              Aplicar
            </button>
          </div>
        </details>
      ) : null}

      {/* Sin JavaScript las casillas no navegan solas: este botón envía el formulario. */}
      <noscript>
        <button type="submit" className="sm-boton">
          Aplicar filtros
        </button>
      </noscript>

      <div className={estilos.pie}>
        <button type="button" className={`sm-boton ${estilos.ver}`} onClick={cerrar} aria-live="polite">
          {pendiente ? "Actualizando…" : `Ver ${total} ${total === 1 ? "resultado" : "resultados"}`}
        </button>
      </div>
    </form>
  );

  return (
    <div className={estilos.lateral}>
      <button type="button" className={estilos.botonFiltrar} aria-haspopup="dialog" onClick={() => setEnHoja(true)}>
        Filtrar{activos > 0 ? ` (${activos})` : ""}
      </button>

      <aside className={estilos.columna} aria-labelledby={enHoja ? undefined : tituloId}>
        {enHoja ? null : panel}
      </aside>

      <dialog ref={hoja} className={estilos.hoja} aria-labelledby={tituloId}>
        {enHoja ? panel : null}
      </dialog>
    </div>
  );
}
