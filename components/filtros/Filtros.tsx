"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useOptimistic, useRef, useTransition } from "react";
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

// Panel "Filtrar" de todos los listados de producto. En escritorio es la columna lateral; en
// celular, el mismo panel se abre como hoja desde abajo (un <dialog> modal) y se cierra con
// "Ver N resultados". Es un formulario GET con casillas reales: sin JavaScript se aplica con su
// botón; con JavaScript cada casilla navega al momento y los números se recalculan en el servidor.
export function Filtros({ base, filtros, grupos, precio, total }: Props) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  // La casilla cambia al instante, sin esperar a que llegue el listado nuevo.
  const [vistos, verOptimista] = useOptimistic(filtros);
  const hoja = useRef<HTMLDialogElement>(null);
  const tituloId = useId();
  const activos = cuantosActivos(vistos);

  const ir = (siguientes: FiltrosActivos) =>
    iniciar(() => {
      verOptimista(siguientes);
      router.push(construirUrl(base, siguientes), { scroll: false });
    });

  // Con la hoja abierta en celular, el fondo no se desplaza.
  useEffect(() => {
    const dialogo = hoja.current;
    if (!dialogo) return;
    const alCerrar = () => document.documentElement.classList.remove("is-scroll-locked");
    dialogo.addEventListener("close", alCerrar);
    return () => {
      dialogo.removeEventListener("close", alCerrar);
      alCerrar();
    };
  }, []);

  const abrir = () => {
    hoja.current?.showModal();
    document.documentElement.classList.add("is-scroll-locked");
  };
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

  return (
    <div className={estilos.lateral}>
      <button type="button" className={estilos.botonFiltrar} aria-haspopup="dialog" onClick={abrir}>
        Filtrar{activos > 0 ? ` (${activos})` : ""}
      </button>

      <dialog ref={hoja} className={estilos.hoja} aria-labelledby={tituloId}>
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
      </dialog>
    </div>
  );
}
