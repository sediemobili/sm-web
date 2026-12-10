// Regla de volumen sobre el total de piezas del carrito:
//   1 a 3   compra normal, sin avisos;
//   4 a 10  aviso de proyecto ("Cotizar proyecto"), pero se puede seguir comprando;
//   11 o más ya no se compra en línea: solo se cotiza (el envío se cotiza aparte).
// La usan el carrito (cliente) y la acción de checkout (servidor), para que no se salte. Este
// archivo no es de cliente: el servidor puede llamar a sus funciones.

import type { Renglon } from "./types";

export const PIEZAS_AVISO = 4;
export const PIEZAS_SOLO_COTIZAR = 11;

export type Tramo = "normal" | "aviso" | "solo-cotizar";

export function tramoVolumen(piezas: number): Tramo {
  if (piezas >= PIEZAS_SOLO_COTIZAR) return "solo-cotizar";
  if (piezas >= PIEZAS_AVISO) return "aviso";
  return "normal";
}

// Piezas y productos distintos de un conjunto de renglones.
export function contar(renglones: Pick<Renglon, "cantidad">[]) {
  return { piezas: renglones.reduce((suma, renglon) => suma + renglon.cantidad, 0), productos: renglones.length };
}
