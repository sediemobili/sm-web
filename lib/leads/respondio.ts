// Implementación con respond.io: crea o actualiza el contacto de cada lead, llena sus campos
// personalizados y le deja una nota interna con el resto de los datos. Usa la API REST
// directamente, sin SDK. Documentación: https://developers.respond.io/ (API v2).
//
// No sustituye al aviso por correo: corre además del sink de LEADS_SINK (lib/leads/index.ts),
// en segundo plano. Nunca hace fallar el formulario: sin RESPOND_IO_TOKEN no hace nada y lo
// anota en el log, y cualquier error o falta de respuesta de respond.io se registra y se traga.
//
// Cada llamada deja una línea en el log con su código y el cuerpo completo de la respuesta, haya
// ido bien o mal: así una prueba en vivo dice exactamente qué contestó respond.io.

import { ETIQUETAS_DESTINO, type Destino } from "@/components/ContactoModal/esquema";
import { getCategories, getProductBySlug, type Category } from "@/lib/data";
import { describirRenglones, fecha, ORIGENES, paginaDeOrigen, type Renglon } from "./resend";
import type { Lead, LeadsSink } from "./types";

const API = "https://api.respond.io/v2";

// Si respond.io no contesta en este tiempo, se da por fallido. Corre en segundo plano (after()).
const LIMITE_MS = 8000;

// Límite del texto de un comentario en respond.io.
const MAX_NOTA = 2000;

// Límite de firstName en respond.io: un nombre más largo hace que rechace el contacto entero.
const MAX_NOMBRE = 90;

// Un contacto recién creado queda un rato en la cola de respond.io, y comentar en él contesta
// 449 ("Please try again in a few minutes"). Solo ese código se reintenta, con estas esperas
// crecientes: cuatro reintentos como máximo, 110 s en total. Va dentro de after(), así que no
// retrasa al usuario; el peor caso (unos 160 s con los tiempos límite) cabe en los 300 s que
// Vercel da por defecto a la función.
const EN_COLA = 449;
const ESPERAS_EN_COLA_MS = [5_000, 15_000, 30_000, 60_000];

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

      const campos = await camposPersonalizados(lead);
      const contacto = await llamar(token, "contacto", lead.origen, `/contact/create_or_update/${identificador}`, {
        ...(lead.nombre ? { firstName: recortar(lead.nombre, MAX_NOMBRE) } : {}),
        ...(lead.email ? { email: lead.email } : {}),
        ...(telefono ? { phone: telefono } : {}),
        ...(campos.length ? { custom_fields: campos } : {}),
      });
      if (!contacto.ok) return;

      // El comentario va al id que devuelve respond.io si lo trae: no depende de que encuentre de
      // nuevo al contacto por un teléfono o un correo que pudo haber normalizado al guardarlo.
      const id = idDeContacto(contacto.cuerpo);
      const ruta = `/contact/${id ? `id:${id}` : identificador}/comment`;
      const cuerpo = { text: await nota(lead) };
      for (let reintento = 0; ; reintento++) {
        const resultado = await llamar(token, "nota", lead.origen, ruta, cuerpo);
        if (resultado.ok) {
          if (reintento > 0) console.info(`[lead] respond.io nota (${lead.origen}): entró tras ${reintento} reintento(s)`);
          break;
        }
        // Cualquier otro error ya quedó registrado en llamar() y no se reintenta.
        if (resultado.estado !== EN_COLA) break;
        if (reintento === ESPERAS_EN_COLA_MS.length) {
          console.error(
            `[lead] respond.io nota (${lead.origen}): sigue en cola (449) tras ${reintento} reintentos; se abandona la nota. El contacto ya existe.`,
          );
          break;
        }
        const espera = ESPERAS_EN_COLA_MS[reintento];
        console.warn(
          `[lead] respond.io nota (${lead.origen}): contacto en cola (449); reintento ${reintento + 1} de ${ESPERAS_EN_COLA_MS.length} en ${espera / 1000} s`,
        );
        await new Promise((resolver) => setTimeout(resolver, espera));
      }
    } catch (error) {
      console.error(`[lead] respond.io falló (${lead.origen}); el lead sigue en el log y en el correo`, error);
    }
  },
};

// Una llamada a la API. Registra siempre el resultado: código y cuerpo completo de la respuesta,
// o el motivo si no hubo respuesta (tiempo agotado, red). estado es null si no hubo respuesta.
type Resultado = { ok: boolean; estado: number | null; cuerpo: string };

async function llamar(token: string, paso: string, origen: string, ruta: string, cuerpo: unknown): Promise<Resultado> {
  const contexto = `[lead] respond.io ${paso} (${origen}) POST ${ruta}`;
  let respuesta: Response;
  try {
    respuesta = await fetch(`${API}${ruta}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(LIMITE_MS),
    });
  } catch (error) {
    const motivo = error instanceof Error && error.name === "TimeoutError" ? `sin respuesta en ${LIMITE_MS} ms` : "error de red";
    console.error(`${contexto} → ${motivo}`, error);
    return { ok: false, estado: null, cuerpo: "" };
  }
  const texto = await respuesta.text();
  const retryAfter = respuesta.headers.get("retry-after");
  const linea = `${contexto} → ${respuesta.status}${retryAfter ? ` (Retry-After: ${retryAfter})` : ""}; cuerpo: ${texto || "(vacío)"}`;
  if (!respuesta.ok) {
    console.error(linea);
    return { ok: false, estado: respuesta.status, cuerpo: texto };
  }
  console.info(linea);
  return { ok: true, estado: respuesta.status, cuerpo: texto };
}

// Corta a un máximo de caracteres sin partir un emoji ni otro par sustituto a la mitad.
function recortar(texto: string, maximo: number) {
  if (texto.length <= maximo) return texto;
  return texto.slice(0, maximo).replace(/[\uD800-\uDBFF]$/, "").trimEnd();
}

function idDeContacto(texto: string) {
  try {
    const datos = JSON.parse(texto) as { contactId?: unknown; id?: unknown };
    const id = datos.contactId ?? datos.id;
    return typeof id === "number" || (typeof id === "string" && /^\d+$/.test(id)) ? String(id) : null;
  } catch {
    return null;
  }
}

// Los formularios piden 10 dígitos nacionales: se les antepone la lada de México. Un número que
// ya traiga el 52 delante se respeta; cualquier otra cosa no se puede normalizar y se descarta.
function internacional(telefono: string | null) {
  const digitos = telefono?.replace(/\D/g, "") ?? "";
  if (digitos.length === 10) return `+52${digitos}`;
  if (digitos.length === 12 && digitos.startsWith("52")) return `+${digitos}`;
  return null;
}

// Campos personalizados ----------------------------------------------------------------
// Campos de lista del espacio de Sedie: respond.io rechaza cualquier valor fuera de su lista, así
// que solo salen de estas tablas. "sede" no se pregunta en el sitio: la llena ventas.

type TipoCliente = "B2B" | "B2C";
type CategoriaInteres =
  | "Sillas"
  | "Escritorios"
  | "Recepciones"
  | "Sofás"
  | "Soft Seating"
  | "Mesas"
  | "Taburetes"
  | "Bancas"
  | "Sillas Escolares"
  | "Proyecto Integral";

type Campo = { name: "tipo_cliente"; value: TipoCliente } | { name: "categoria_interes"; value: CategoriaInteres };

// "¿Para dónde es?" del modal de contacto. "otro" no se manda.
const TIPO_POR_DESTINO: Partial<Record<Destino, TipoCliente>> = {
  oficina: "B2B",
  proyecto: "B2B",
  casa: "B2C",
};

// "¿Qué estás buscando?" del modal de contacto. "Mobiliario en general" no se manda.
const CATEGORIA_POR_RESPUESTA: Record<string, CategoriaInteres> = {
  Sillas: "Sillas",
  Escritorios: "Escritorios",
  Recepciones: "Recepciones",
  Mesas: "Mesas",
  "Sofás y soft seating": "Sofás",
};

// Categoría del sitio → valor de respond.io. Las subcategorías suben hasta la primera que esté
// aquí: sillas-escolares tiene la suya; el resto de sillas de oficina queda en "Sillas".
const CATEGORIA_POR_SLUG: Record<string, CategoriaInteres> = {
  "sillas-escolares": "Sillas Escolares",
  "sillas-de-oficina": "Sillas",
  escritorios: "Escritorios",
  recepciones: "Recepciones",
  sofas: "Sofás",
  "soft-seating": "Soft Seating",
  mesas: "Mesas",
  taburetes: "Taburetes",
  bancas: "Bancas",
};

async function camposPersonalizados(lead: Lead): Promise<Campo[]> {
  const campos: Campo[] = [];
  const tipo =
    lead.origen === "venta-empresarial" ? "B2B" : lead.destino ? TIPO_POR_DESTINO[lead.destino as Destino] : undefined;
  if (tipo) campos.push({ name: "tipo_cliente", value: tipo });

  const categoria =
    lead.destino === "proyecto"
      ? "Proyecto Integral"
      : lead.categorias?.length
        ? CATEGORIA_POR_RESPUESTA[lead.categorias[0]]
        : lead.renglones?.length
          ? await categoriaDeProducto(lead.renglones[0].slug)
          : undefined;
  if (categoria) campos.push({ name: "categoria_interes", value: categoria });
  return campos;
}

// La categoría con que el sitio presenta el producto (la subcategoría si la tiene, como en su
// ficha), llevada a la tabla de arriba. Si el producto no se encuentra, no se manda nada.
async function categoriaDeProducto(slug: string) {
  const [producto, categorias] = await Promise.all([getProductBySlug(slug).catch(() => null), getCategories()]);
  if (!producto) return undefined;
  const suyas = categorias.filter((c) => producto.categories.includes(c.slug));
  const principal = suyas.find((c) => c.parentSlug !== null) ?? suyas[0];
  const madre = new Map(categorias.map((c): [string, Category["parentSlug"]] => [c.slug, c.parentSlug]));
  for (let actual: string | null = principal?.slug ?? null; actual; actual = madre.get(actual) ?? null) {
    if (CATEGORIA_POR_SLUG[actual]) return CATEGORIA_POR_SLUG[actual];
  }
  return undefined;
}

// Nota ------------------------------------------------------------------------------------

// Nota en texto plano: de dónde vino, lo que respondió, los productos y cuándo. Si pasa del
// límite de respond.io se recorta, con aviso: el correo a ventas siempre lleva el lead completo.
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
  const texto = partes.filter(Boolean).join("\n\n");

  if (texto.length <= MAX_NOTA) return texto;
  const aviso = "\n\n[Nota recortada: el lead completo está en el correo a ventas]";
  return texto.slice(0, MAX_NOTA - aviso.length) + aviso;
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
