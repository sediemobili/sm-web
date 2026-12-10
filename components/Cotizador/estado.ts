// Estado de la acción en su propio archivo: en un archivo "use server" solo pueden exportarse
// funciones asíncronas.

import type { ErroresContacto } from "@/components/ContactoModal/esquema";

export type EstadoCotizador = {
  estado: "inicial" | "exito" | "error";
  errores: ErroresContacto;
  mensaje: string | null;
};

export const estadoInicialCotizador: EstadoCotizador = { estado: "inicial", errores: {}, mensaje: null };
