// Vista previa del correo de aviso a ventas con datos de ejemplo: uno de contacto y uno de
// cotización, en HTML y en texto plano. Usa el mismo código que el envío real (lib/leads/correo.ts).
//
//   pnpm correo:vista-previa
//
// Escribe en .vista-previa/ (fuera del repo). El logo apunta al PNG local de public/; en el correo
// real es la URL absoluta del sitio.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { correoHtml, correoTexto, type DatosCorreo } from "../../lib/leads/correo.ts";

const SALIDA = path.resolve(".vista-previa");
const LOGO = "../public/media/marca/sediemobili-correo.png";

const contacto: DatosCorreo = {
  lead: {
    nombre: "Mariana Treviño",
    email: "mariana.trevino@ejemplo.com",
    telefono: "81 1234 5678",
    empresa: "Grupo Industrial del Norte",
    interes: null,
    mensaje: "Estamos por abrir un piso nuevo en San Pedro y buscamos sillas ergonómicas para el equipo.\nNos interesa ver opciones con soporte lumbar.",
    origen: "modal-contacto",
    destino: "oficina",
    categorias: ["Sillas", "Escritorios"],
    volumen: "De 20 a 50 personas",
    plazo: "En el próximo mes",
    renglones: null,
    creadoEn: "2026-12-09T16:42:00.000Z",
  },
  pagina: "https://sediemobili.com/product-category/sillas-de-oficina/silla-ejecutiva/",
  renglones: null,
  logo: LOGO,
};

const cotizacion: DatosCorreo = {
  lead: {
    nombre: "Jorge Salinas",
    email: "jsalinas@ejemplo.com",
    telefono: "55 8765 4321",
    empresa: null,
    interes: null,
    mensaje: "¿Tienen entrega en Querétaro?",
    origen: "cotizacion",
    destino: null,
    categorias: null,
    volumen: null,
    plazo: null,
    renglones: [],
    creadoEn: "2026-12-09T18:05:00.000Z",
  },
  pagina: "https://sediemobili.com/cotizacion/",
  renglones: [
    { producto: "Eugenia", variante: "Negro · Malla", cantidad: 12, url: "https://sediemobili.com/product/eugenia/" },
    { producto: "Zero", variante: "Gris", cantidad: 12, url: "https://sediemobili.com/product/zero/" },
    { producto: "Flight", variante: null, cantidad: 2, url: "https://sediemobili.com/product/flight/" },
  ],
  logo: LOGO,
};

await mkdir(SALIDA, { recursive: true });
for (const [nombre, datos] of Object.entries({ contacto, cotizacion })) {
  await writeFile(path.join(SALIDA, `${nombre}.html`), correoHtml(datos));
  await writeFile(path.join(SALIDA, `${nombre}.txt`), correoTexto(datos));
}
console.info(`Vista previa en ${SALIDA}: contacto.html, cotizacion.html y sus .txt`);
