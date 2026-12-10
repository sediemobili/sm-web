// Correo de aviso a ventas: arma el HTML y el texto plano de un lead. Es puro (no lee red, base ni
// cabeceras): resend.ts le pasa los datos ya resueltos y scripts/correo/vista-previa.ts lo usa con
// datos de ejemplo. Por eso sus imports son relativos y con extensión: los resuelve también Node.
//
// Orden pensado para el celular: lo urgente (quién, de dónde, qué busca), los botones para
// contactar, el detalle y, al final y discreto, la fecha y la página de origen.
//
// HTML de correo: tablas, estilos en línea y colores repetidos a mano, porque Gmail y Outlook no
// leen custom properties ni hojas externas. Los valores salen de app/styles/tokens.css. La única
// hoja <style> lleva lo que no puede ir en línea: modo oscuro y botones apilados en el celular.

import { ETIQUETAS_DESTINO, type Destino } from "../../components/ContactoModal/esquema.ts";
import { EMPRESA } from "../sitio.ts";
import type { Lead } from "./types.ts";

export type Renglon = { producto: string; variante: string | null; cantidad: number; url: string | null };

export type DatosCorreo = {
  lead: Lead;
  // Página desde la que se envió el formulario (Referer), si se conoce.
  pagina: string | null;
  // Renglones de la cotización ya descritos; null si el lead no es una cotización.
  renglones: Renglon[] | null;
  // URL absoluta del logo en PNG: los clientes de correo no muestran SVG.
  logo: string;
};

export const ORIGENES: Record<Exclude<Lead["origen"], "newsletter">, string> = {
  cotizacion: "Solicitud de cotización",
  "cotizador-proyecto": "Cotizador de proyectos",
  "modal-contacto": "Formulario de contacto",
  "venta-empresarial": "Formulario de contacto (Venta empresarial)",
  whatsapp: "Botón de WhatsApp",
  mariana: "Asistente Mariana",
};

export const fecha = (iso: string) =>
  new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeStyle: "short", timeZone: "America/Mexico_City" }).format(
    new Date(iso),
  ) + " (hora del centro de México)";

// Los formularios piden 10 dígitos nacionales: se les antepone la lada de México. Un número que
// ya traiga el 52 delante se respeta; cualquier otra cosa no se puede normalizar y da null.
export function internacional(telefono: string | null) {
  const digitos = telefono?.replace(/\D/g, "") ?? "";
  if (digitos.length === 10) return `+52${digitos}`;
  if (digitos.length === 12 && digitos.startsWith("52")) return `+${digitos}`;
  return null;
}

const piezas = (renglones: Renglon[]) => renglones.reduce((suma, r) => suma + r.cantidad, 0);
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

// Contenido ---------------------------------------------------------------------------------

type Boton = { texto: string; enlace: string };
type Dato = [etiqueta: string, valor: string | null];

function contenido({ lead, renglones }: DatosCorreo) {
  const origen = ORIGENES[lead.origen as keyof typeof ORIGENES] ?? lead.origen;
  const busca =
    lead.categorias?.join(", ") ||
    lead.interes ||
    (renglones?.length
      ? `${plural(renglones.length, "producto", "productos")}, ${plural(piezas(renglones), "pieza", "piezas")}`
      : null);

  const telefono = internacional(lead.telefono);
  const marcar = telefono ?? lead.telefono?.replace(/[^\d+]/g, "") ?? "";
  const botones: Boton[] = [];
  if (marcar) botones.push({ texto: "Llamar", enlace: `tel:${marcar}` });
  // wa.me pide el número internacional sin "+"; si no se pudo normalizar, no hay botón.
  if (telefono) botones.push({ texto: "WhatsApp", enlace: `https://wa.me/${telefono.slice(1)}` });
  if (lead.email) botones.push({ texto: "Responder por correo", enlace: `mailto:${lead.email}` });

  const contacto: Dato[] = [
    ["Teléfono", lead.telefono],
    ["Correo", lead.email],
  ];
  const respuestas: Dato[] = [
    ["Es para", lead.destino ? (ETIQUETAS_DESTINO[lead.destino as Destino] ?? lead.destino) : null],
    // "Qué busca" no se repite aquí: ya va en la franja de arriba.
    ["Para cuántas personas", lead.volumen],
    ["Para cuándo", lead.plazo],
    ["Necesidades", lead.necesidades?.length ? lead.necesidades.map((necesidad) => `• ${necesidad}`).join("\n") : null],
    ["Mensaje", lead.mensaje],
  ];

  return {
    origen,
    nombre: lead.nombre || "Sin nombre",
    empresa: lead.empresa,
    busca,
    botones,
    contacto: contacto.filter(([, valor]) => valor),
    respuestas: respuestas.filter(([, valor]) => valor),
  };
}

// HTML ----------------------------------------------------------------------------------------

// Tokens del sitio (app/styles/tokens.css). El fondo oscuro sale de --color-tinta y sus
// superficies; ver la hoja de modo oscuro más abajo.
const C = {
  tinta: "#0a0807",
  fondo: "#ffffff",
  fondoSuave: "#edeae5",
  texto: "#5f5146",
  acento: "#5a3a21",
};
const TITULO = "'Raleway', Helvetica, Arial, sans-serif";
const TEXTO = "'Albert Sans', Helvetica, Arial, sans-serif";

const escapar = (valor: string) =>
  valor.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const conSaltos = (valor: string) => escapar(valor).replace(/\n/g, "<br>");

// Etiqueta pequeña en versalitas sobre su valor: se lee igual en una columna de celular.
const etiqueta = (texto: string) =>
  `<div class="sm-texto" style="font-family:${TEXTO};font-size:12px;line-height:1.5;letter-spacing:0.5px;text-transform:uppercase;color:${C.texto}">${escapar(texto)}</div>`;

const titulo = (texto: string) =>
  `<h2 class="sm-tinta" style="margin:0 0 12px;font-family:${TITULO};font-size:18px;line-height:1.15;font-weight:600;color:${C.tinta}">${escapar(texto)}</h2>`;

function datos(filas: Dato[]) {
  return filas
    .map(
      ([nombre, valor]) =>
        `<tr><td style="padding:0 0 14px">${etiqueta(nombre)}<div class="sm-tinta" style="font-family:${TEXTO};font-size:16px;line-height:1.5;color:${C.tinta}">${conSaltos(valor!)}</div></td></tr>`,
    )
    .join("");
}

// Botón "a prueba de balas": la celda lleva el color (Outlook ignora el padding del enlace) y el
// enlace ocupa toda la celda para que el área táctil sea el botón entero. En escritorio van en
// fila; bajo 520 px la hoja de estilos los apila a todo lo ancho.
function botones(lista: Boton[]) {
  if (!lista.length) return "";
  const ancho = Math.floor(552 / lista.length);
  const celdas = lista
    .map(
      ({ texto, enlace }) =>
        `<!--[if mso]><td width="${ancho}" valign="top" style="padding:0 4px"><![endif]--><div class="sm-boton" style="display:inline-block;width:100%;max-width:${ancho - 8}px;margin:0 4px 8px;vertical-align:top"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${C.acento}" style="border-radius:40px;background:${C.acento};mso-padding-alt:14px 12px"><a href="${escapar(enlace)}" style="display:block;padding:14px 12px;border-radius:40px;font-family:${TEXTO};font-size:16px;line-height:1.2;font-weight:600;color:#ffffff;text-decoration:none">${escapar(texto)}</a></td></tr></table></div><!--[if mso]></td><![endif]-->`,
    )
    .join("");
  return `<tr><td class="sm-celda" style="padding:0 20px 20px;font-size:0;text-align:center"><!--[if mso]><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><![endif]-->${celdas}<!--[if mso]></tr></table><![endif]--></td></tr>`;
}

function productos(renglones: Renglon[]) {
  const filas = renglones
    .map(({ producto, variante, cantidad, url }) => {
      const nombre = url
        ? `<a href="${escapar(url)}" class="sm-enlace" style="color:${C.acento};text-decoration:underline">${escapar(producto)}</a>`
        : escapar(producto);
      const detalle = variante
        ? `<div class="sm-texto" style="font-size:14px;line-height:1.5;color:${C.texto}">${escapar(variante)}</div>`
        : "";
      return `<tr><td class="sm-linea" style="padding:12px 12px 12px 0;border-top:1px solid ${C.fondoSuave};font-family:${TEXTO};font-size:16px;line-height:1.5;vertical-align:top"><span class="sm-tinta" style="color:${C.tinta}">${nombre}</span>${detalle}</td><td class="sm-linea sm-tinta" align="right" style="padding:12px 0;border-top:1px solid ${C.fondoSuave};font-family:${TEXTO};font-size:16px;line-height:1.5;font-weight:600;color:${C.tinta};white-space:nowrap;vertical-align:top">× ${cantidad}</td></tr>`;
    })
    .join("");
  const total = `<tr><td class="sm-linea sm-texto" style="padding:12px 12px 0 0;border-top:1px solid ${C.fondoSuave};font-family:${TEXTO};font-size:14px;line-height:1.5;color:${C.texto}">Total de piezas</td><td class="sm-linea sm-tinta" align="right" style="padding:12px 0 0;border-top:1px solid ${C.fondoSuave};font-family:${TEXTO};font-size:16px;line-height:1.5;font-weight:600;color:${C.tinta}">${piezas(renglones)}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${filas}${total}</table>`;
}

// Modo oscuro: Apple Mail y Outlook (prefers-color-scheme y [data-ogsc]) usan estos colores; la
// app de Gmail invierte por su cuenta, y por eso la cabecera ya es oscura con el logo blanco.
const HOJA = `
:root { color-scheme: light dark; supported-color-schemes: light dark; }
@media (max-width: 520px) {
  .sm-boton { max-width: 100% !important; display: block !important; margin: 0 0 8px !important; }
  .sm-celda { padding-left: 20px !important; padding-right: 20px !important; }
}
@media (prefers-color-scheme: dark) {
  .sm-pagina { background: ${C.tinta} !important; }
  .sm-tarjeta { background: #1d1815 !important; }
  .sm-tinta { color: ${C.fondoSuave} !important; }
  .sm-texto { color: #c9bdb1 !important; }
  .sm-enlace { color: #d9b48f !important; }
  .sm-linea { border-color: #3a312b !important; }
  .sm-pie { background: #151110 !important; }
}
[data-ogsc] .sm-tinta { color: ${C.fondoSuave} !important; }
[data-ogsc] .sm-texto { color: #c9bdb1 !important; }
[data-ogsc] .sm-enlace { color: #d9b48f !important; }
[data-ogsb] .sm-pagina { background: ${C.tinta} !important; }
[data-ogsb] .sm-tarjeta { background: #1d1815 !important; }
[data-ogsb] .sm-pie { background: #151110 !important; }
`;

export function correoHtml(datosCorreo: DatosCorreo) {
  const { lead, pagina, renglones, logo } = datosCorreo;
  const c = contenido(datosCorreo);
  const resumen = [c.nombre, c.empresa].filter(Boolean).join(" · ") + (c.busca ? ` — ${c.busca}` : "");

  const urgente = `<tr><td style="padding:28px 24px 20px">
    <div style="font-family:${TEXTO};font-size:12px;line-height:1.5;letter-spacing:0.5px;text-transform:uppercase;font-weight:600;color:${C.acento}" class="sm-enlace">${escapar(c.origen)}</div>
    <h1 class="sm-tinta" style="margin:4px 0 0;font-family:${TITULO};font-size:28px;line-height:1.15;letter-spacing:-0.5px;font-weight:600;color:${C.tinta}">${escapar(c.nombre)}</h1>
    ${c.empresa ? `<div class="sm-texto" style="margin-top:4px;font-family:${TEXTO};font-size:18px;line-height:1.5;color:${C.texto}">${escapar(c.empresa)}</div>` : ""}
    ${c.busca ? `<div style="margin-top:16px">${etiqueta("Busca")}<div class="sm-tinta" style="font-family:${TEXTO};font-size:18px;line-height:1.5;font-weight:600;color:${C.tinta}">${escapar(c.busca)}</div></div>` : ""}
  </td></tr>`;

  const seccion = (cuerpo: string) =>
    `<tr><td class="sm-linea" style="padding:24px 24px 10px;border-top:1px solid ${C.fondoSuave}">${cuerpo}</td></tr>`;

  const detalle = [
    c.contacto.length ? seccion(titulo("Contacto") + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${datos(c.contacto)}</table>`) : "",
    c.respuestas.length ? seccion(titulo("Lo que respondió") + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${datos(c.respuestas)}</table>`) : "",
    renglones?.length ? seccion(titulo("Productos") + productos(renglones) + `<div style="height:14px;line-height:14px;font-size:0">&nbsp;</div>`) : "",
  ].join("");

  const paginaHtml = pagina
    ? `<br>Desde <a href="${escapar(pagina)}" class="sm-texto" style="color:${C.texto};text-decoration:underline;word-break:break-all">${escapar(pagina)}</a>`
    : "";
  const pie = `<tr><td class="sm-pie sm-texto" bgcolor="${C.fondoSuave}" style="padding:16px 24px;background:${C.fondoSuave};font-family:${TEXTO};font-size:13px;line-height:1.5;color:${C.texto}">Recibido el ${escapar(fecha(lead.creadoEn))}${paginaHtml}</td></tr>`;

  return `<!DOCTYPE html>
<html lang="es" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapar(`${EMPRESA.nombre} · ${c.origen}`)}</title>
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><style>* { font-family: Arial, sans-serif !important; }</style><![endif]-->
<link href="https://fonts.googleapis.com/css2?family=Albert+Sans:wght@400;600&family=Raleway:wght@600&display=swap" rel="stylesheet">
<style>${HOJA}</style>
</head>
<body class="sm-pagina" style="margin:0;padding:0;background:${C.fondoSuave};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escapar(resumen)}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" class="sm-pagina" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.fondoSuave}" style="background:${C.fondoSuave}">
<tr><td align="center" style="padding:24px 12px">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">
<tr><td bgcolor="${C.tinta}" style="padding:22px 24px;background:${C.tinta};border-radius:14px 14px 0 0"><img src="${escapar(logo)}" width="180" height="33" alt="${escapar(EMPRESA.nombre)}" style="display:block;width:180px;height:auto;border:0;font-family:${TEXTO};font-size:18px;font-weight:600;color:#ffffff"></td></tr>
<tr><td class="sm-tarjeta" bgcolor="${C.fondo}" style="background:${C.fondo};border-radius:0 0 14px 14px;overflow:hidden">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${urgente}
${botones(c.botones)}
${detalle}
${pie}
</table>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
}

// Texto plano ---------------------------------------------------------------------------------

export function correoTexto(datosCorreo: DatosCorreo) {
  const { lead, pagina, renglones } = datosCorreo;
  const c = contenido(datosCorreo);
  const bloque = (titulo: string, filas: Dato[]) =>
    [titulo.toUpperCase(), ...filas.map(([nombre, valor]) => `${nombre}: ${valor}`)].join("\n");

  const partes = [
    [c.origen.toUpperCase(), c.nombre, c.empresa, c.busca ? `Busca: ${c.busca}` : null].filter(Boolean).join("\n"),
  ];
  if (c.botones.length) {
    partes.push(
      c.botones
        .map(({ texto, enlace }) => `${texto}: ${enlace.replace(/^(tel|mailto):/, "")}`)
        .join("\n"),
    );
  }
  if (c.respuestas.length) partes.push(bloque("Lo que respondió", c.respuestas));
  if (renglones?.length) {
    partes.push(
      [
        "PRODUCTOS",
        ...renglones.map(
          (r) => `- ${r.cantidad} × ${r.producto}${r.variante ? ` (${r.variante})` : ""}${r.url ? `\n  ${r.url}` : ""}`,
        ),
        `Total de piezas: ${piezas(renglones)}`,
      ].join("\n"),
    );
  }
  partes.push(["--", `Recibido el ${fecha(lead.creadoEn)}`, pagina ? `Desde ${pagina}` : null].filter(Boolean).join("\n"));
  return partes.join("\n\n");
}
