// Cliente mínimo de la Admin API de Shopify (GraphQL), con fetch y sin SDK. Solo servidor.
//
// La app es del panel de desarrolladores (Dev Dashboard): no hay token fijo. El token se obtiene
// con el grant client credentials en https://{tienda}.myshopify.com/admin/oauth/access_token y
// dura 24 horas (expires_in = 86399). Se guarda en memoria hasta poco antes de caducar.
// Documentación: shopify.dev/docs/apps/build/authentication-authorization/client-credentials-grant
//
// Variables: SHOPIFY_STORE_DOMAIN (sedie-mobili-….myshopify.com), SHOPIFY_CLIENT_ID y
// SHOPIFY_CLIENT_SECRET.

export const VERSION_API = "2026-10";

// Margen antes de que caduque el token para pedir uno nuevo.
const MARGEN_TOKEN_MS = 10 * 60 * 1000;
const LIMITE_MS = 60_000;
// Por debajo de estos puntos libres en la cubeta de la API, se espera a que se recupere.
const RESERVA_PUNTOS = 300;
const ESPERAS_THROTTLED_MS = [2_000, 5_000, 10_000];

const esperar = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));

function config() {
  const dominio = process.env.SHOPIFY_STORE_DOMAIN?.trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
  const clientId = process.env.SHOPIFY_CLIENT_ID?.trim();
  const clientSecret = process.env.SHOPIFY_CLIENT_SECRET?.trim();
  if (!dominio || !clientId || !clientSecret) {
    throw new Error("Faltan SHOPIFY_STORE_DOMAIN, SHOPIFY_CLIENT_ID o SHOPIFY_CLIENT_SECRET.");
  }
  return { dominio, clientId, clientSecret };
}

let token: { valor: string; caduca: number } | null = null;

async function tokenVigente() {
  if (token && Date.now() < token.caduca - MARGEN_TOKEN_MS) return token.valor;
  const { dominio, clientId, clientSecret } = config();
  const respuesta = await fetch(`https://${dominio}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret }),
    signal: AbortSignal.timeout(LIMITE_MS),
  });
  const texto = await respuesta.text();
  if (!respuesta.ok) throw new Error(`Shopify no dio token (${respuesta.status}): ${texto}`);
  const datos = JSON.parse(texto) as { access_token: string; expires_in: number; scope?: string };
  token = { valor: datos.access_token, caduca: Date.now() + datos.expires_in * 1000 };
  console.info(`[shopify] token nuevo; permisos: ${datos.scope ?? "(sin dato)"}`);
  return token.valor;
}

type Costo = { throttleStatus?: { currentlyAvailable: number; restoreRate: number } };
type RespuestaGraphql<T> = {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
  extensions?: { cost?: Costo };
};

// Una operación GraphQL. Si Shopify contesta THROTTLED, espera y reintenta; si la cubeta de
// puntos queda baja, espera a que se recupere antes de devolver, para no chocar en la siguiente.
export async function graphql<T>(consulta: string, variables: Record<string, unknown> = {}): Promise<T> {
  const { dominio } = config();
  for (let intento = 0; ; intento++) {
    const respuesta = await fetch(`https://${dominio}/admin/api/${VERSION_API}/graphql.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": await tokenVigente() },
      body: JSON.stringify({ query: consulta, variables }),
      signal: AbortSignal.timeout(LIMITE_MS),
    });
    const texto = await respuesta.text();
    if (!respuesta.ok) throw new Error(`Shopify GraphQL respondió ${respuesta.status}: ${texto}`);
    const cuerpo = JSON.parse(texto) as RespuestaGraphql<T>;

    const throttled = cuerpo.errors?.some((error) => error.extensions?.code === "THROTTLED");
    if (throttled && intento < ESPERAS_THROTTLED_MS.length) {
      await esperar(ESPERAS_THROTTLED_MS[intento]);
      continue;
    }
    if (cuerpo.errors?.length) throw new Error(`Shopify GraphQL: ${JSON.stringify(cuerpo.errors)}`);

    const cubeta = cuerpo.extensions?.cost?.throttleStatus;
    if (cubeta && cubeta.currentlyAvailable < RESERVA_PUNTOS && cubeta.restoreRate > 0) {
      await esperar(((RESERVA_PUNTOS - cubeta.currentlyAvailable) / cubeta.restoreRate) * 1000);
    }
    return cuerpo.data as T;
  }
}
