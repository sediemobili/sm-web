// Contrato de guardado de leads: lo cumplen resend (aviso por correo) y respondio.

// Cada origen pide campos distintos (el newsletter solo email, WhatsApp solo nombre y
// teléfono), así que todo lo que no sea origen es opcional.
export type Lead = {
  nombre: string | null;
  email: string | null;
  telefono: string | null;
  empresa: string | null;
  interes: string | null;
  mensaje: string | null;
  origen:
    | "modal-contacto"
    | "venta-empresarial"
    | "newsletter"
    | "cotizacion"
    | "cotizador-proyecto"
    | "whatsapp"
    | "mariana";
  // Respuestas del asistente del modal de contacto; null en los demás orígenes.
  destino: string | null;
  categorias: string[] | null;
  volumen: string | null;
  plazo: string | null;
  // Renglones del carrito o del cotizador de proyectos; null en los demás orígenes.
  renglones: { slug: string; variacionId: number | null; cantidad: number }[] | null;
  // Necesidades escritas a mano en el cotizador de proyectos ("10 sillas para sala de juntas").
  necesidades?: string[] | null;
  creadoEn: string;
};

export type LeadsSink = {
  guardarLead(lead: Lead): Promise<void>;
};
