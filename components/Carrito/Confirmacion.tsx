"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { useCotizacion } from "@/lib/cotizacion";
import { sinOptimizar } from "@/lib/imagenes";
import estilos from "./Confirmacion.module.css";

export type Agregado = {
  nombre: string;
  // La opción elegida ("Con cabecera") o, si no hay, la categoría.
  detalle: string | null;
  imagen: string | null;
  cantidad: number;
};

type Contexto = { mostrar: (agregado: Agregado, origen?: HTMLElement | null) => void };

const ConfirmacionContexto = createContext<Contexto | null>(null);

// Confirmación de "Agregar al carrito", la misma en la ficha y en las tarjetas: un panel que no
// saca a la persona de la página, con el producto y dos salidas, "Ver carrito" y "Seguir viendo".
// Es un diálogo no modal: el foco entra en él para poder elegir con el teclado, y al cerrarlo
// (Seguir viendo o Escape) vuelve al botón que agregó. Clic fuera o cambiar de página lo cierra.
export function ConfirmacionProvider({ children }: { children: React.ReactNode }) {
  const [agregado, setAgregado] = useState<Agregado | null>(null);
  // Cambia en cada agregado: dos seguidos del mismo producto también vuelven a anunciarse.
  const [vez, setVez] = useState(0);
  const retornoFoco = useRef<HTMLElement | null>(null);

  const mostrar = useCallback((nuevo: Agregado, origen: HTMLElement | null = null) => {
    retornoFoco.current = origen;
    setAgregado(nuevo);
    setVez((previa) => previa + 1);
  }, []);

  const cerrar = useCallback((devolverFoco: boolean) => {
    setAgregado(null);
    if (devolverFoco) retornoFoco.current?.focus();
    retornoFoco.current = null;
  }, []);

  const valor = useMemo(() => ({ mostrar }), [mostrar]);

  return (
    <ConfirmacionContexto.Provider value={valor}>
      {children}
      {agregado ? (
        <Panel key={vez} agregado={agregado} onCerrar={cerrar} />
      ) : null}
    </ConfirmacionContexto.Provider>
  );
}

export function useConfirmacion() {
  const contexto = useContext(ConfirmacionContexto);
  if (!contexto) throw new Error("useConfirmacion necesita ConfirmacionProvider (va en app/(sitio)/layout.tsx).");
  return contexto;
}

function Panel({ agregado, onCerrar }: { agregado: Agregado; onCerrar: (devolverFoco: boolean) => void }) {
  const { piezas } = useCotizacion();
  const panel = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const ruta = usePathname();
  const rutaInicial = useRef(ruta);

  useEffect(() => titulo.current?.focus(), []);

  // Cambiar de página (por ejemplo, con "Ver carrito") lo cierra.
  useEffect(() => {
    if (ruta !== rutaInicial.current) onCerrar(false);
  }, [ruta, onCerrar]);

  useEffect(() => {
    const alPulsar = (evento: KeyboardEvent) => {
      if (evento.key === "Escape" && !document.querySelector("dialog[open]")) onCerrar(true);
    };
    const alTocar = (evento: PointerEvent) => {
      if (!panel.current?.contains(evento.target as Node)) onCerrar(false);
    };
    document.addEventListener("keydown", alPulsar);
    document.addEventListener("pointerdown", alTocar);
    return () => {
      document.removeEventListener("keydown", alPulsar);
      document.removeEventListener("pointerdown", alTocar);
    };
  }, [onCerrar]);

  return (
    <div ref={panel} className={estilos.panel} role="dialog" aria-modal="false" aria-labelledby={`${id}-titulo`}>
      <p id={`${id}-titulo`} ref={titulo} tabIndex={-1} className={estilos.titulo} role="status">
        <span aria-hidden="true" className={estilos.palomita}>
          ✓
        </span>{" "}
        {agregado.cantidad === 1 ? "Agregado a tu carrito" : `${agregado.cantidad} agregados a tu carrito`}
      </p>

      <div className={estilos.producto}>
        <span className={estilos.foto}>
          {agregado.imagen ? (
            <Image
              src={agregado.imagen}
              unoptimized={sinOptimizar(agregado.imagen)}
              alt=""
              width={64}
              height={64}
              sizes="64px"
            />
          ) : null}
        </span>
        <span className={estilos.texto}>
          <span className={estilos.nombre}>{agregado.nombre}</span>
          {agregado.detalle ? <span className={estilos.detalle}>{agregado.detalle}</span> : null}
          <span className={estilos.detalle}>
            Cantidad: {agregado.cantidad} · En tu carrito: {piezas} {piezas === 1 ? "pieza" : "piezas"}
          </span>
        </span>
      </div>

      <div className={estilos.acciones}>
        <Link href="/cotizacion/" className="sm-boton">
          Ver carrito
        </Link>
        <button type="button" className="sm-boton sm-boton--secundario" onClick={() => onCerrar(true)}>
          Seguir viendo
        </button>
      </div>
    </div>
  );
}
