// Implementación con Resend: avisa por correo a ventas de cada lead y manda los suscriptores del
// newsletter a los contactos de Resend. Usa la API REST directamente, sin SDK.
//
// El correo nunca hace fallar el formulario: si falta RESEND_API_KEY o Resend falla, el lead
// completo se escribe en el log del servidor (así no se pierde) y el error se registra y se traga.

import { headers } from "next/headers";
import { getProductBySlug } from "@/lib/data";
import { absoluta, SITE } from "@/lib/seo";
import { AVISOS_LEADS, EMPRESA, SEGMENTO_BOLETIN } from "@/lib/sitio";
import { correoHtml, correoTexto, ORIGENES, type DatosCorreo, type Renglon } from "./correo";
import type { Lead, LeadsSink } from "./types";

const API = "https://api.resend.com";

export const resendSink: LeadsSink = {
  async guardarLead(lead: Lead) {
    try {
      if (lead.origen === "newsletter") await crearContacto(lead);
      else await enviarAviso(lead, await paginaDeOrigen());
      console.info(`[lead] ${lead.origen}: enviado a Resend`);
    } catch (error) {
      console.error(`[lead] Resend falló (${lead.origen}); el lead queda solo en este log:`, JSON.stringify(lead), error);
    }
  },
};

async function llamar(ruta: string, cuerpo: unknown) {
  const clave = process.env.RESEND_API_KEY?.trim();
  if (!clave) throw new Error("Falta RESEND_API_KEY.");
  const respuesta = await fetch(`${API}${ruta}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  if (!respuesta.ok) throw new Error(`Resend ${ruta} respondió ${respuesta.status}: ${await respuesta.text()}`);
}

// Newsletter: el suscriptor entra a los contactos de Resend y, si está definido, al segmento.
async function crearContacto(lead: Lead) {
  if (!lead.email) throw new Error("Suscripción sin correo.");
  await llamar("/contacts", {
    email: lead.email,
    unsubscribed: false,
    ...(SEGMENTO_BOLETIN ? { segments: [{ id: SEGMENTO_BOLETIN }] } : {}),
  });
}

// La Server Action llega como POST a la página donde está el formulario: el Referer es esa página.
export async function paginaDeOrigen() {
  try {
    return (await headers()).get("referer");
  } catch {
    return null;
  }
}

// Aviso a ventas ------------------------------------------------------------------
// El HTML y el texto plano los arma correo.ts; aquí solo se resuelven los datos y se envía.

// Logo en PNG (los clientes de correo no muestran SVG), servido desde el propio sitio.
const LOGO = "/media/marca/sediemobili-correo.png";

async function enviarAviso(lead: Lead, pagina: string | null) {
  const origen = ORIGENES[lead.origen as keyof typeof ORIGENES];
  const quien = [lead.nombre, lead.empresa].filter(Boolean).join(" · ") || "sin nombre";
  const datos: DatosCorreo = {
    lead,
    pagina,
    renglones: lead.renglones ? await describirRenglones(lead.renglones) : null,
    logo: absoluta(LOGO),
  };

  await llamar("/emails", {
    from: AVISOS_LEADS.remitente,
    to: AVISOS_LEADS.para,
    cc: AVISOS_LEADS.copia,
    reply_to: lead.email || AVISOS_LEADS.responderA,
    // Texto plano en JSON: "&" viaja tal cual, sin escapar a "&amp;".
    subject: `${EMPRESA.nombre} · ${origen}: ${quien}`,
    html: correoHtml(datos),
    text: correoTexto(datos),
  });
}

export async function describirRenglones(renglones: NonNullable<Lead["renglones"]>): Promise<Renglon[]> {
  return Promise.all(
    renglones.map(async ({ slug, variacionId, cantidad }) => {
      const producto = await getProductBySlug(slug).catch(() => null);
      const variacion = producto?.variations.find((v) => v.id === variacionId);
      return {
        producto: producto?.name ?? slug,
        variante: variacion ? Object.values(variacion.attributes).join(" · ") || null : null,
        cantidad,
        url: producto ? new URL(producto.path, SITE).toString() : null,
      };
    }),
  );
}
