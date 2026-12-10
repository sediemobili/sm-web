"use client";

import { useCotizador } from "./contexto";

// Botón que abre el cotizador de proyectos. Solo va donde hay intención de volumen: el banner
// de la home y /venta-empresarial/ (el carrito lo abre con lo que trae).
export function BotonCotizador({ label = "Cotizar proyecto", className = "sm-boton" }: { label?: string; className?: string }) {
  const { abrir } = useCotizador();
  return (
    <button
      type="button"
      className={className}
      aria-haspopup="dialog"
      onClick={(evento) => abrir({ origen: evento.currentTarget })}
    >
      {label}
    </button>
  );
}
