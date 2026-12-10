"use server";

import { z } from "zod";
import { validarContacto } from "@/components/ContactoModal/esquema";
import { guardarLead } from "@/lib/leads";
import type { EstadoCotizador } from "./estado";
import { MAX_LINEAS, MAX_NECESIDAD } from "./tipos";

const esquemaProyecto = z.object({
  renglones: z
    .array(z.object({ slug: z.string(), variacionId: z.number().nullable(), cantidad: z.number().int().positive() }))
    .max(MAX_LINEAS),
  necesidades: z.array(z.string().trim().min(1).max(MAX_NECESIDAD)).max(MAX_LINEAS),
});

function leerProyecto(valor: FormDataEntryValue | null) {
  try {
    return esquemaProyecto.safeParse(JSON.parse(String(valor ?? "")));
  } catch {
    return null;
  }
}

// Envío del cotizador de proyectos: mismo destino que el resto de leads (correo a ventas y
// respond.io), con origen "cotizador-proyecto" y la lista completa.
export async function enviarProyecto(_previo: EstadoCotizador, formData: FormData): Promise<EstadoCotizador> {
  const { datos, errores } = validarContacto({ ...Object.fromEntries(formData), interes: "Proyecto Integral" });
  if (!datos) return { estado: "error", errores, mensaje: "Revisa los campos marcados." };

  const proyecto = leerProyecto(formData.get("proyecto"));
  if (!proyecto?.success || proyecto.data.renglones.length + proyecto.data.necesidades.length === 0) {
    return { estado: "error", errores: {}, mensaje: "Tu proyecto está vacío: agrega al menos un producto o una necesidad." };
  }

  try {
    await guardarLead({
      ...datos,
      origen: "cotizador-proyecto",
      destino: null,
      categorias: null,
      volumen: null,
      plazo: null,
      renglones: proyecto.data.renglones.length ? proyecto.data.renglones : null,
      necesidades: proyecto.data.necesidades.length ? proyecto.data.necesidades : null,
      creadoEn: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[lead] no se pudo guardar el proyecto", error);
    return { estado: "error", errores: {}, mensaje: "No pudimos enviar tu proyecto. Inténtalo de nuevo en un momento." };
  }

  return { estado: "exito", errores: {}, mensaje: null };
}
