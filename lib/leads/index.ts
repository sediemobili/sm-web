// Punto de entrada: cada lead pasa por Resend (lib/leads/resend.ts), que avisa por correo a ventas
// y, si falta RESEND_API_KEY o Resend falla, deja el lead completo en el log. Además, cada lead se
// manda a respond.io (lib/leads/respondio.ts), que decide qué orígenes le tocan y nunca lanza error.
//
// El correo va antes de responder: es lo que asegura que el lead no se pierda. respond.io va con
// after(), cuando el usuario ya tiene su confirmación: es una integración interna y nadie debe
// esperarla. Solo se llama desde Server Actions.

import { after } from "next/server";
import { resendSink } from "./resend";
import { respondioSink } from "./respondio";
import type { Lead, LeadsSink } from "./types";

export const guardarLead = async (lead: Lead) => {
  await resendSink.guardarLead(lead);
  after(() => respondioSink.guardarLead(lead));
};

export type { Lead, LeadsSink };
