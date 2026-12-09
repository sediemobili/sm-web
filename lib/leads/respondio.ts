// Implementación con respond.io: crea o actualiza el contacto de cada lead y le deja una nota
// interna con el resto de los datos. Usa la API REST directamente, sin SDK.
// Documentación: https://developers.respond.io/ (API v2, base https://api.respond.io/v2).
//
// No sustituye al aviso por correo: corre además del sink de LEADS_SINK (lib/leads/index.ts).
// Nunca hace fallar el formulario: sin RESPOND_IO_TOKEN no hace nada y lo anota en el log, y
// cualquier error o falta de respuesta de respond.io se registra y se traga.
//
// Los datos que no son nombre, correo y teléfono van como comentario (nota interna, no se le
// envía al contacto) y no como campos personalizados, que en el espacio de respond.io no están
// configurados.

import { ETIQUETAS_DESTINO, type Destino } from "@/components/ContactoModal/esquema";
import { describirRenglones, fecha, ORIGENES, paginaDeOrigen, type Renglon } from "./resend";
import type { Lead, LeadsSink } from "./types";

const API = "https://api.respond.io/v2";

// Si respond.io no contesta en este tiempo, se da por fallido. Corre en segundo plano (after()).
const LIMITE_MS = 8000;

// El boletín se queda solo en Resend; Mariana está oculta del sitio.
const ORIGENES_RESPONDIO = new Set<Lead["origen"]>(["cotizacion", "modal-contacto", "venta-empresarial", "whatsapp"]);

export const respondioSink: LeadsSink = {
  async guardarLead(lead: Lead) {
    if (!ORIGENES_RESPONDIO.has(lead.origen)) return;
    const token = process.env.RESPOND_IO_TOKEN?.trim();
    if (!token) {
      console.warn(`[lead] sin RESPOND_IO_TOKEN: el lead (${lead.origen}) no se manda a respond.io`);
      return;
    }
    try {
      const telefono = internacional(lead.telefono);
      // Se identifica por teléfono si lo hay y, si no, por correo.
      const identificador = telefono ? `phone:${telefono}` : lead.email ? `email:${lead.email}` : null;
      if (!identificador) throw new Error("Lead sin teléfono ni correo.");

      await llamar(token, `/contact/create_or_update/${identificador}`, {
        ...(lead.nombre ? { firstName: lead.nombre } : {}),
        ...(lead.email ? { email: lead.email } : {}),
        ...(telefono ? { phone: telefono } : {}),
      });
      await llamar(token, `/contact/${identificador}/comment`, { text: await nota(lead) });
      console.info(`[lead] respond.io: contacto ${identificador} creado o actualizado, con nota (${lead.origen})`);
    } catch (error) {
      console.error(`[lead] respond.io falló (${lead.origen}); el lead sigue en el log y en el correo`, error);
    }
  },
};

async function llamar(token: string, ruta: string, cuerpo: unknown) {
  const respuesta = await fetch(`${API}${ruta}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(LIMITE_MS),
  });
  if (!respuesta.ok) throw new Error(`respond.io ${ruta} respondió ${respuesta.status}: ${await respuesta.text()}`);
}

// Los formularios piden 10 dígitos nacionales: se les antepone la lada de México. Un número que
// ya traiga el 52 delante se respeta; cualquier otra cosa no se puede normalizar y se descarta.
function internacional(telefono: string | null) {
  const digitos = telefono?.replace(/\D/g, "") ?? "";
  if (digitos.length === 10) return `+52${digitos}`;
  if (digitos.length === 12 && digitos.startsWith("52")) return `+${digitos}`;
  return null;
}

// Nota en texto plano: de dónde vino, lo que respondió, los productos y cuándo.
async function nota(lead: Lead) {
  const origen = ORIGENES[lead.origen as keyof typeof ORIGENES];
  const pagina = await paginaDeOrigen();
  const filas = (pares: [string, string | null][]) =>
    pares.filter(([, valor]) => valor).map(([etiqueta, valor]) => `${etiqueta}: ${valor}`);

  const partes = [
    `Lead del sitio web: ${origen}`,
    filas([
      ["Empresa", lead.empresa],
      ["Es para", lead.destino ? (ETIQUETAS_DESTINO[lead.destino as Destino] ?? lead.destino) : null],
      ["Qué busca", lead.categorias?.join(", ") || lead.interes],
      ["Para cuántas personas", lead.volumen],
      ["Para cuándo", lead.plazo],
      ["Mensaje", lead.mensaje],
    ]).join("\n"),
  ];
  if (lead.renglones) partes.push(productos(await describirRenglones(lead.renglones)));
  partes.push(filas([["Fecha", fecha(lead.creadoEn)], ["Página", pagina]]).join("\n"));
  return partes.filter(Boolean).join("\n\n");
}

function productos(renglones: Renglon[]) {
  const total = renglones.reduce((suma, r) => suma + r.cantidad, 0);
  return [
    "Productos:",
    ...renglones.map(
      (r) => `- ${r.cantidad} × ${r.producto}${r.variante ? ` (${r.variante})` : ""}${r.url ? ` ${r.url}` : ""}`,
    ),
    `Total de piezas: ${total}`,
  ].join("\n");
}
