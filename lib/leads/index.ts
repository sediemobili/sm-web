// Punto de entrada: LEADS_SINK elige dónde se guarda el lead. Además, cada lead se manda a
// respond.io (lib/leads/respondio.ts), que decide qué orígenes le tocan y nunca lanza error.
//
// El guardado (y el correo de Resend) va antes de responder: es lo que asegura que el lead no
// se pierda. respond.io va con after(), cuando el usuario ya tiene su confirmación: es una
// integración interna y nadie debe esperarla. Solo se llama desde Server Actions.

import { after } from "next/server";
import { consoleSink } from "./console";
import { dbSink } from "./db";
import { resendSink } from "./resend";
import { respondioSink } from "./respondio";
import type { Lead, LeadsSink } from "./types";

function selectSink(): LeadsSink {
  // Sin definir o vacío se toma console, el valor por defecto del proyecto.
  const sink = process.env.LEADS_SINK?.trim() || "console";
  if (sink === "console") return consoleSink;
  if (sink === "db") return dbSink;
  if (sink === "resend") return resendSink;
  throw new Error(`LEADS_SINK no reconocido: "${sink}". Valores válidos: console, db, resend.`);
}

export const guardarLead = async (lead: Lead) => {
  await selectSink().guardarLead(lead);
  after(() => respondioSink.guardarLead(lead));
};

export type { Lead, LeadsSink };
