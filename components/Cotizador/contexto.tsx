"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { LineaProyecto } from "./tipos";

type Abrir = {
  // Con qué arranca el proyecto (lo que trae el carrito). Sin ella se retoma el borrador.
  inicial?: LineaProyecto[];
  // Quién lo abrió: recupera el foco al cerrar.
  origen?: HTMLElement | null;
};

type Contexto = {
  abierto: boolean;
  // Si el proyecto arrancó con lo del carrito: el cotizador lo dice en su entrada.
  desdeCarrito: boolean;
  lineas: LineaProyecto[];
  setLineas: React.Dispatch<React.SetStateAction<LineaProyecto[]>>;
  abrir: (opciones?: Abrir) => void;
  cerrar: () => void;
};

const CotizadorContexto = createContext<Contexto | null>(null);

// Estado del cotizador de proyectos. Vive en el layout para que lo abran el carrito, el banner
// de la home y los botones de /venta-empresarial/; la ventana la pinta el header, que ya tiene
// el índice de productos. El proyecto es una copia: cerrar no toca el carrito, y el borrador
// sigue ahí si se vuelve a abrir en la misma visita.
export function CotizadorProvider({ children }: { children: React.ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const [desdeCarrito, setDesdeCarrito] = useState(false);
  const [lineas, setLineas] = useState<LineaProyecto[]>([]);
  const retornoFoco = useRef<HTMLElement | null>(null);

  const abrir = useCallback((opciones: Abrir = {}) => {
    retornoFoco.current = opciones.origen ?? null;
    setDesdeCarrito(Boolean(opciones.inicial));
    if (opciones.inicial) setLineas(opciones.inicial);
    setAbierto(true);
  }, []);

  const cerrar = useCallback(() => {
    setAbierto(false);
    retornoFoco.current?.focus();
    retornoFoco.current = null;
  }, []);

  const valor = useMemo(
    () => ({ abierto, desdeCarrito, lineas, setLineas, abrir, cerrar }),
    [abierto, desdeCarrito, lineas, abrir, cerrar],
  );
  return <CotizadorContexto.Provider value={valor}>{children}</CotizadorContexto.Provider>;
}

export function useCotizador() {
  const contexto = useContext(CotizadorContexto);
  if (!contexto) throw new Error("useCotizador necesita CotizadorProvider (va en app/(sitio)/layout.tsx).");
  return contexto;
}
