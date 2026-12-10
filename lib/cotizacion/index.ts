// El carrito del sitio. Antes era la lista de cotización: conserva su nombre en el código y su
// clave en localStorage ("sm-cotizacion"), así lo que la gente ya tenía guardado sigue ahí.
export { CotizacionProvider, useCotizacion } from "./contexto";
export type { Renglon } from "./types";
export { contar, PIEZAS_AVISO, PIEZAS_SOLO_COTIZAR, tramoVolumen, type Tramo } from "./volumen";
