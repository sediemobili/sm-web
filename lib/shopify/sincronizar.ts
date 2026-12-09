// Sincronización del catálogo de Sedie hacia Shopify, como borradores. La lanza la ruta
// app/api/sincronizar-shopify/ (Vercel Cron cada madrugada, o a mano). Solo servidor.
//
// Reglas:
// - Idempotente: cada producto se amarra por su slug de la API de Sedie, guardado en el metafield
//   sedie.id (valor único) y buscado con productByIdentifier(customId). Correrla dos veces
//   actualiza, no duplica. El handle de Shopify es el slug con que el sitio publica el producto.
// - Nunca borra ni archiva productos, ni cambia su estado después de crearlos: se crean en
//   BORRADOR y no se publican en ningún canal.
// - productSet sustituye las listas que recibe (metafields, variantes, imágenes): al actualizar
//   solo se mandan las imágenes si cambiaron, y los metafields propios van aparte (metafieldsSet),
//   para no borrar los que el equipo añada en Shopify.
// - Por lotes: cada ejecución trabaja hasta PRESUPUESTO_MS y guarda dónde se quedó en un
//   metafield de datos de la app (AppInstallation, oculto en el admin). La siguiente sigue ahí.
// - modificado_desde: tras una pasada completa, la siguiente solo pide a la API lo que cambió.

import { createHash } from "node:crypto";
import { getCategories, type Category } from "@/lib/data";
import { slugsDelSitio } from "@/lib/data/sedie-api";
import { listarProductosModificados, type ProductoApi } from "@/lib/data/sedie-api/cliente";
import { aProducto, fotosApi } from "@/lib/data/sedie-api/mapeo";
import { graphql } from "./admin";

const NAMESPACE = "sedie";
// Tipo del metafield sedie.id: el único que admite Shopify para identificadores propios (customId).
const TIPO_ID = "id";
// Tiempo de trabajo por ejecución: deja margen hasta los 300 s de la función.
const PRESUPUESTO_MS = 240_000;
// Si una ejecución se corta sin liberar el candado, caduca solo pasado este tiempo.
const CANDADO_MS = 320_000;
// Margen al calcular el modificado_desde siguiente, por si los relojes no coinciden.
const MARGEN_RELOJ_MS = 5 * 60 * 1000;

// Precios: desactivado hasta que la API los traiga (hoy precio_base y precios_por_material llegan
// null). Mientras tanto Shopify deja la variante por defecto, con precio 0. Ver variantesConPrecio.
const PRECIOS_ACTIVOS = false;

type Corrida = {
  desde: string | null;
  inicio: string;
  // Slug de la API del último producto tratado (se recorren en orden de slug).
  ultimoSlug: string | null;
  // El actualizado más antiguo de los que hay que reintentar en la siguiente pasada.
  reintentarDesde: string | null;
};

type Estado = {
  // modificado_desde de la próxima pasada; null hasta completar la primera (que trae todo).
  siguienteDesde: string | null;
  corrida: Corrida | null;
  candadoHasta: number;
};

const ESTADO_INICIAL: Estado = { siguienteDesde: null, corrida: null, candadoHasta: 0 };

export type Resumen = {
  estado: "completa" | "parcial" | "ocupada";
  desde: string | null;
  revisados: number;
  creados: number;
  actualizados: number;
  saltados: number;
  errores: number;
  motivosSalto: Record<string, number>;
  pendientes: number;
  segundos: number;
};

const minimo = (a: string | null, b: string | null) => (!a ? b : !b ? a : a < b ? a : b);
const huellaDe = (valor: unknown) => createHash("sha256").update(JSON.stringify(valor)).digest("hex").slice(0, 32);

// Estado en Shopify --------------------------------------------------------------------------

async function leerEstado() {
  const datos = await graphql<{
    currentAppInstallation: { id: string; metafield: { value: string } | null };
  }>(`query { currentAppInstallation { id metafield(namespace: "${NAMESPACE}", key: "sincronizacion") { value } } }`);
  const { id, metafield } = datos.currentAppInstallation;
  const estado = metafield ? ({ ...ESTADO_INICIAL, ...JSON.parse(metafield.value) } as Estado) : { ...ESTADO_INICIAL };
  return { instalacion: id, estado };
}

async function guardarEstado(instalacion: string, estado: Estado) {
  await metafieldsSet([
    { ownerId: instalacion, namespace: NAMESPACE, key: "sincronizacion", type: "json", value: JSON.stringify(estado) },
  ]);
}

type MetafieldSet = { ownerId: string; namespace: string; key: string; type: string; value: string };

async function metafieldsSet(metafields: MetafieldSet[]) {
  const datos = await graphql<{ metafieldsSet: { userErrors: { field: string[] | null; message: string }[] } }>(
    `mutation($metafields: [MetafieldsSetInput!]!) {
      metafieldsSet(metafields: $metafields) { userErrors { field message } }
    }`,
    { metafields },
  );
  if (datos.metafieldsSet.userErrors.length) {
    throw new Error(`metafieldsSet: ${JSON.stringify(datos.metafieldsSet.userErrors)}`);
  }
}

// productSet y productByIdentifier con customId exigen que la definición del metafield sea de
// tipo "id" (valores únicos por defecto). Si existe con otro tipo, se borra y se crea de nuevo.
// Se borra sin sus valores (deleteAllAssociatedMetafields: false): al crear la nueva definición,
// Shopify valida los metafields que ya existan y convierte a "id" los válidos, así que ningún
// producto pierde su amarre.
async function asegurarDefinicionId() {
  const existente = await graphql<{ metafieldDefinitions: { nodes: { id: string; type: { name: string } }[] } }>(
    `query { metafieldDefinitions(ownerType: PRODUCT, namespace: "${NAMESPACE}", key: "id", first: 1) { nodes { id type { name } } } }`,
  );
  const definicion = existente.metafieldDefinitions.nodes[0];
  if (definicion?.type.name === TIPO_ID) return;
  if (definicion) {
    const borrado = await graphql<{ metafieldDefinitionDelete: { deletedDefinitionId: string | null; userErrors: { message: string }[] } }>(
      `mutation($identificador: MetafieldDefinitionIdentifierInput!) {
        metafieldDefinitionDelete(identifier: $identificador, deleteAllAssociatedMetafields: false) {
          deletedDefinitionId
          userErrors { field message }
        }
      }`,
      { identificador: { ownerType: "PRODUCT", namespace: NAMESPACE, key: "id" } },
    );
    if (!borrado.metafieldDefinitionDelete.deletedDefinitionId) {
      throw new Error(`metafieldDefinitionDelete: ${JSON.stringify(borrado.metafieldDefinitionDelete.userErrors)}`);
    }
    console.info(`[shopify] definición sedie.id de tipo "${definicion.type.name}" borrada para crearla como "${TIPO_ID}"`);
  }
  const datos = await graphql<{
    metafieldDefinitionCreate: { createdDefinition: { id: string } | null; userErrors: { message: string }[] };
  }>(
    `mutation($definicion: MetafieldDefinitionInput!) {
      metafieldDefinitionCreate(definition: $definicion) { createdDefinition { id } userErrors { field message } }
    }`,
    {
      definicion: {
        name: "ID de Sedie",
        description: "Slug del producto en la API de Sedie. Lo escribe la sincronización: no editar.",
        namespace: NAMESPACE,
        key: "id",
        type: TIPO_ID,
        ownerType: "PRODUCT",
        capabilities: { uniqueValues: { enabled: true } },
      },
    },
  );
  if (!datos.metafieldDefinitionCreate.createdDefinition) {
    throw new Error(`metafieldDefinitionCreate: ${JSON.stringify(datos.metafieldDefinitionCreate.userErrors)}`);
  }
  console.info(`[shopify] definición del metafield sedie.id creada, de tipo "${TIPO_ID}" (valores únicos)`);
}

// Un producto --------------------------------------------------------------------------------

type Existente = { id: string; handle: string; huella: { value: string } | null; imagenes: { value: string } | null };

async function buscar(slugApi: string): Promise<Existente | null> {
  const datos = await graphql<{ productByIdentifier: Existente | null }>(
    `query($identificador: ProductIdentifierInput!) {
      productByIdentifier(identifier: $identificador) {
        id handle
        huella: metafield(namespace: "${NAMESPACE}", key: "huella") { value }
        imagenes: metafield(namespace: "${NAMESPACE}", key: "imagenes") { value }
      }
    }`,
    { identificador: { customId: { namespace: NAMESPACE, key: "id", value: slugApi } } },
  );
  return datos.productByIdentifier;
}

// Preparado para cuando la API traiga precios: cada material es una variante con su precio. Al
// activarlo, productSet sustituye la variante por defecto por estas. Con solo precio_base (sin
// materiales) falta decidir cómo se expresa la variante única: hoy no se manda nada.
function variantesConPrecio(producto: ProductoApi) {
  if (!PRECIOS_ACTIVOS) return null;
  const materiales = Object.entries(producto.precios_por_material ?? {});
  if (materiales.length === 0) return null;
  return {
    productOptions: [{ name: "Material", values: materiales.map(([nombre]) => ({ name: nombre })) }],
    variants: materiales.map(([nombre, precio]) => ({
      optionValues: [{ optionName: "Material", name: nombre }],
      price: String(precio),
    })),
  };
}

// Etiquetas: la línea sin el prefijo "Línea " y la categoría del sitio con sus madres.
function etiquetas(producto: ProductoApi, categoriasProducto: string[], categorias: Category[]) {
  const porSlug = new Map(categorias.map((categoria) => [categoria.slug, categoria]));
  const nombres = new Set<string>();
  if (producto.linea) nombres.add(producto.linea.replace(/^l[ií]nea\s+/i, "").trim());
  for (const slug of categoriasProducto) {
    for (let actual = porSlug.get(slug); actual; actual = actual.parentSlug ? porSlug.get(actual.parentSlug) : undefined) {
      nombres.add(actual.name);
    }
  }
  return [...nombres].filter(Boolean);
}

type Resultado = { accion: "creado" | "actualizado" } | { accion: "saltado"; motivo: string; reintentar: boolean };

async function sincronizarProducto(
  producto: ProductoApi,
  slugs: Map<string, string>,
  categorias: Category[],
): Promise<Resultado> {
  const handle = slugs.get(producto.slug);
  // Un producto recién dado de alta puede no estar aún en el catálogo en caché del sitio (se
  // renueva cada hora): se reintenta en la siguiente pasada en vez de inventar un handle.
  if (!handle) return { accion: "saltado", motivo: "aún sin ficha en el sitio", reintentar: true };

  const sitio = aProducto(producto, { slug: handle, wp: null, generica: false, categorias });
  const fotos = fotosApi(producto, true);
  const precios = variantesConPrecio(producto);
  const contenido = {
    title: producto.nombre,
    descriptionHtml: sitio.description ?? "",
    productType: producto.tipo ?? "",
    tags: etiquetas(producto, sitio.categories, categorias),
    handle,
  };
  const huellaImagenes = huellaDe(fotos);
  const huella = huellaDe({ contenido, huellaImagenes, precios: [producto.precio_base, producto.precios_por_material] });

  const existente = await buscar(producto.slug);
  if (existente?.huella?.value === huella) return { accion: "saltado", motivo: "sin cambios", reintentar: false };

  const archivos = fotos.map((src) => ({ originalSource: src, contentType: "IMAGE", alt: producto.nombre }));
  const imagenesCambiaron = existente?.imagenes?.value !== huellaImagenes;
  const propios = [
    { namespace: NAMESPACE, key: "id", type: TIPO_ID, value: producto.slug },
    { namespace: NAMESPACE, key: "huella", type: "single_line_text_field", value: huella },
    { namespace: NAMESPACE, key: "imagenes", type: "single_line_text_field", value: huellaImagenes },
  ];

  const input = {
    ...contenido,
    ...(existente
      ? {}
      : // Al crear: borrador y metafields propios en la misma operación (si falla, no queda nada).
        { status: "DRAFT", metafields: propios }),
    ...(imagenesCambiaron ? { files: archivos } : {}),
    ...(precios ?? {}),
  };

  // Con identificador actualiza ese producto; sin él, lo crea.
  const datos = await graphql<{
    productSet: { product: { id: string; handle: string } | null; userErrors: { field: string[] | null; message: string; code: string | null }[] };
  }>(
    existente
      ? `mutation($identificador: ProductSetIdentifiers!, $input: ProductSetInput!) {
          productSet(identifier: $identificador, input: $input, synchronous: true) {
            product { id handle }
            userErrors { field message code }
          }
        }`
      : `mutation($input: ProductSetInput!) {
          productSet(input: $input, synchronous: true) {
            product { id handle }
            userErrors { field message code }
          }
        }`,
    existente ? { identificador: { id: existente.id }, input } : { input },
  );
  const { product, userErrors } = datos.productSet;
  if (userErrors.length || !product) throw new Error(`productSet: ${JSON.stringify(userErrors)}`);
  if (product.handle !== handle) {
    console.warn(`[shopify] ${producto.slug}: Shopify dejó el handle "${product.handle}" en vez de "${handle}"`);
  }

  // Al actualizar, los metafields propios van aparte para no borrar los demás del producto.
  if (existente) await metafieldsSet(propios.slice(1).map((metafield) => ({ ...metafield, ownerId: product.id })));
  return { accion: existente ? "actualizado" : "creado" };
}

// Ejecución ----------------------------------------------------------------------------------

export async function sincronizar(): Promise<Resumen> {
  const inicio = Date.now();
  const { instalacion, estado } = await leerEstado();
  const resumen: Resumen = {
    estado: "parcial",
    desde: null,
    revisados: 0,
    creados: 0,
    actualizados: 0,
    saltados: 0,
    errores: 0,
    motivosSalto: {},
    pendientes: 0,
    segundos: 0,
  };

  if (Date.now() < estado.candadoHasta) {
    console.warn("[shopify] ya hay una sincronización en marcha; esta no hace nada");
    return { ...resumen, estado: "ocupada" };
  }
  estado.candadoHasta = Date.now() + CANDADO_MS;
  await guardarEstado(instalacion, estado);

  const corrida: Corrida = estado.corrida ?? {
    desde: estado.siguienteDesde,
    inicio: new Date().toISOString(),
    ultimoSlug: null,
    reintentarDesde: null,
  };
  resumen.desde = corrida.desde;

  try {
    await asegurarDefinicionId();
    const [modificados, slugs, categorias] = await Promise.all([
      listarProductosModificados(corrida.desde),
      slugsDelSitio(),
      getCategories(),
    ]);
    const cola = modificados
      .sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
      .filter((producto) => !corrida.ultimoSlug || producto.slug > corrida.ultimoSlug);
    console.info(
      `[shopify] ${corrida.ultimoSlug ? "sigue la pasada" : "pasada nueva"}: ${modificados.length} productos ` +
        `${corrida.desde ? `modificados desde ${corrida.desde}` : "(todos)"}; ${cola.length} por tratar`,
    );

    for (const [indice, producto] of cola.entries()) {
      if (Date.now() - inicio > PRESUPUESTO_MS) {
        resumen.pendientes = cola.length - indice;
        break;
      }
      resumen.revisados++;
      try {
        const resultado = await sincronizarProducto(producto, slugs, categorias);
        if (resultado.accion === "saltado") {
          resumen.saltados++;
          resumen.motivosSalto[resultado.motivo] = (resumen.motivosSalto[resultado.motivo] ?? 0) + 1;
          if (resultado.reintentar) corrida.reintentarDesde = minimo(corrida.reintentarDesde, producto.actualizado);
          if (resultado.motivo !== "sin cambios") console.info(`[shopify] saltado ${producto.slug}: ${resultado.motivo}`);
        } else {
          resumen[resultado.accion === "creado" ? "creados" : "actualizados"]++;
          console.info(`[shopify] ${resultado.accion} ${producto.slug}`);
        }
      } catch (error) {
        // Un producto que falla no detiene la pasada: se registra y se reintenta en la siguiente.
        resumen.errores++;
        corrida.reintentarDesde = minimo(corrida.reintentarDesde, producto.actualizado);
        console.error(`[shopify] error en ${producto.slug}:`, error instanceof Error ? error.message : error);
      }
      corrida.ultimoSlug = producto.slug;
    }

    if (resumen.pendientes === 0) {
      // Pasada completa: la siguiente pide lo modificado desde que empezó esta (menos un margen),
      // o desde el más antiguo que haya que reintentar.
      const desdeInicio = new Date(Date.parse(corrida.inicio) - MARGEN_RELOJ_MS).toISOString();
      const desdeReintento = corrida.reintentarDesde
        ? new Date(Date.parse(corrida.reintentarDesde) - 1000).toISOString()
        : null;
      estado.siguienteDesde = minimo(desdeInicio, desdeReintento);
      estado.corrida = null;
      resumen.estado = "completa";
    } else {
      estado.corrida = corrida;
    }
  } finally {
    estado.candadoHasta = 0;
    await guardarEstado(instalacion, estado);
    resumen.segundos = Math.round((Date.now() - inicio) / 1000);
    console.info(
      `[shopify] ${resumen.estado}: ${resumen.creados} creados, ${resumen.actualizados} actualizados, ` +
        `${resumen.saltados} saltados ${JSON.stringify(resumen.motivosSalto)}, ${resumen.errores} errores, ` +
        `${resumen.pendientes} pendientes para la siguiente ejecución (${resumen.segundos} s)`,
    );
  }
  return resumen;
}
