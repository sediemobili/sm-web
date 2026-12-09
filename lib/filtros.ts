// Filtros de los listados de producto: catálogo, búsqueda, categoría, colección y procedencia.
// Viven en la URL, así que un listado filtrado se puede compartir; el canonical de esas URL es
// siempre el listado sin filtros (lo pone cada página).
//
// Solo importa tipos: lo usan el servidor (para filtrar y contar) y el panel en el navegador
// (para construir las URL al marcar una casilla).

import type { Category, Collection, DatoFiltrable, Product } from "./data";

export const POR_PAGINA = 24;

// Grupos de casillas. "categoria" solo se ofrece en el catálogo y la búsqueda, donde se mezclan
// todas; los datos filtrables solo aparecen cuando algún producto de la página los tiene.
export const CLAVES_LISTA = ["categoria", "tipo", "linea", "material", "color", "disponibilidad", "medidas"] as const;
export type ClaveLista = (typeof CLAVES_LISTA)[number];

const TITULOS: Record<ClaveLista, string> = {
  categoria: "Categoría",
  tipo: "Tipo de producto",
  linea: "Línea",
  material: "Material",
  color: "Color",
  disponibilidad: "Disponibilidad",
  medidas: "Medidas",
};

export type Filtros = {
  listas: Record<ClaveLista, string[]>;
  precio: { min: number | null; max: number | null };
  pagina: number;
};

type Parametros = Record<string, string | string[] | undefined>;

// Leer y escribir la URL --------------------------------------------------------------------

// Admite el parámetro repetido (?tipo=a&tipo=b, como lo manda el formulario sin JavaScript) y
// separado por comas.
const valoresDe = (valor: string | string[] | undefined) => [
  ...new Set(
    (Array.isArray(valor) ? valor : valor ? [valor] : [])
      .flatMap((texto) => texto.split(","))
      .map((texto) => texto.trim())
      .filter(Boolean),
  ),
];

const numeroDe = (valor: string | string[] | undefined) => {
  const numero = Number(Array.isArray(valor) ? valor[0] : valor);
  return valor !== undefined && valor !== "" && Number.isFinite(numero) && numero >= 0 ? numero : null;
};

export const sinFiltros = (): Filtros => ({
  listas: Object.fromEntries(CLAVES_LISTA.map((clave) => [clave, []])) as unknown as Filtros["listas"],
  precio: { min: null, max: null },
  pagina: 1,
});

export function leerFiltros(parametros: Parametros): Filtros {
  const filtros = sinFiltros();
  for (const clave of CLAVES_LISTA) filtros.listas[clave] = valoresDe(parametros[clave]);
  // Enlaces anteriores al rediseño: ?coleccion= era el filtro de colección, hoy parte de Línea.
  if (filtros.listas.linea.length === 0) filtros.listas.linea = valoresDe(parametros.coleccion);
  filtros.precio = { min: numeroDe(parametros.precio_min), max: numeroDe(parametros.precio_max) };
  const pagina = Number(Array.isArray(parametros.pagina) ? parametros.pagina[0] : parametros.pagina);
  filtros.pagina = Number.isFinite(pagina) && pagina > 1 ? Math.floor(pagina) : 1;
  return filtros;
}

// Solo se escribe lo que no es el valor por defecto: sin filtros, la URL es la base limpia. La
// base puede traer ya sus parámetros (la búsqueda trae ?q=): se conservan.
export function construirUrl(base: string, filtros: Filtros) {
  const [ruta, propios = ""] = base.split("?");
  const query = new URLSearchParams(propios);
  for (const clave of CLAVES_LISTA) for (const valor of filtros.listas[clave]) query.append(clave, valor);
  if (filtros.precio.min !== null) query.set("precio_min", String(filtros.precio.min));
  if (filtros.precio.max !== null) query.set("precio_max", String(filtros.precio.max));
  if (filtros.pagina > 1) query.set("pagina", String(filtros.pagina));
  const texto = query.toString();
  return texto ? `${ruta}?${texto}` : ruta;
}

// Los parámetros propios de la base (la consulta de la búsqueda), para reenviarlos en el
// formulario sin JavaScript.
export const parametrosDeBase = (base: string) => [...new URLSearchParams(base.split("?")[1] ?? "")];

// Cambios: todos vuelven a la página 1, salvo conPagina.
export const conPagina = (filtros: Filtros, pagina: number): Filtros => ({ ...filtros, pagina });

export function alternar(filtros: Filtros, clave: ClaveLista, slug: string): Filtros {
  const actuales = filtros.listas[clave];
  const siguientes = actuales.includes(slug) ? actuales.filter((valor) => valor !== slug) : [...actuales, slug];
  return { ...filtros, listas: { ...filtros.listas, [clave]: siguientes }, pagina: 1 };
}

export const conPrecio = (filtros: Filtros, precio: Filtros["precio"]): Filtros => ({ ...filtros, precio, pagina: 1 });

export const hayFiltros = (filtros: Filtros) =>
  CLAVES_LISTA.some((clave) => filtros.listas[clave].length > 0) ||
  filtros.precio.min !== null ||
  filtros.precio.max !== null;

export const cuantosActivos = (filtros: Filtros) =>
  CLAVES_LISTA.reduce((suma, clave) => suma + filtros.listas[clave].length, 0) +
  (filtros.precio.min !== null || filtros.precio.max !== null ? 1 : 0);

// Valores de cada producto ------------------------------------------------------------------

// Minúsculas y sin acentos: "Sofá" y "sofa" son el mismo valor.
const normalizar = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

const slugDe = (texto: string) =>
  normalizar(texto)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// Para unir la línea de la API ("Línea Air Duo") con la colección de WordPress ("Air Duo").
const llave = (texto: string) => normalizar(texto).replace(/[^a-z0-9]/g, "");

type Valor = { slug: string; etiqueta: string };

export type Contexto = { categorias: Category[]; colecciones: Collection[] };

function categoriasRaiz(producto: Product, { categorias }: Contexto): Valor[] {
  const porSlug = new Map(categorias.map((categoria) => [categoria.slug, categoria]));
  const raices = new Map<string, Valor>();
  for (const slug of producto.categories) {
    let actual = porSlug.get(slug);
    while (actual?.parentSlug && porSlug.has(actual.parentSlug)) actual = porSlug.get(actual.parentSlug);
    if (actual) raices.set(actual.slug, { slug: actual.slug, etiqueta: actual.name });
  }
  return [...raices.values()];
}

// La línea de la API y las colecciones de WordPress son la misma idea: se unen por nombre, y si
// existe la colección, manda su slug y su nombre.
function lineas(producto: Product, { colecciones }: Contexto): Valor[] {
  const nombres = [
    ...(producto.linea ? [producto.linea.replace(/^l[ií]nea\s+/i, "")] : []),
    ...producto.collections.map((slug) => colecciones.find((coleccion) => coleccion.slug === slug)?.name ?? slug),
  ];
  const valores = new Map<string, Valor>();
  for (const nombre of nombres) {
    const coleccion = colecciones.find((candidata) => llave(candidata.name) === llave(nombre));
    const valor = coleccion ? { slug: coleccion.slug, etiqueta: coleccion.name } : { slug: slugDe(nombre), etiqueta: nombre.trim() };
    if (valor.slug) valores.set(valor.slug, valor);
  }
  return [...valores.values()];
}

const filtrable = (clave: DatoFiltrable) => (producto: Product) =>
  (producto.filtrables?.[clave] ?? [])
    .map((texto) => ({ slug: slugDe(texto), etiqueta: texto.trim() }))
    .filter((valor) => valor.slug);

const VALORES: Record<ClaveLista, (producto: Product, contexto: Contexto) => Valor[]> = {
  categoria: categoriasRaiz,
  tipo: (producto) => (producto.tipo && slugDe(producto.tipo) ? [{ slug: slugDe(producto.tipo), etiqueta: producto.tipo.trim() }] : []),
  linea: lineas,
  material: filtrable("material"),
  color: filtrable("color"),
  disponibilidad: filtrable("disponibilidad"),
  medidas: filtrable("medidas"),
};

// Filtrar y contar --------------------------------------------------------------------------

export type Opcion = { slug: string; etiqueta: string; cantidad: number; activa: boolean };
export type Grupo = { clave: ClaveLista; titulo: string; opciones: Opcion[] };
export type RangoPrecio = { min: number; max: number };
export type Activo = { etiqueta: string; filtros: Filtros };

export type Resultado = {
  productos: Product[];
  // Los filtros de la URL sin los valores que no existen en este listado.
  filtros: Filtros;
  grupos: Grupo[];
  precio: RangoPrecio | null;
  activos: Activo[];
};

// claves: los grupos que se ofrecen en esta página (con o sin "categoria").
export function filtrar(delAmbito: Product[], pedidos: Filtros, contexto: Contexto, claves: readonly ClaveLista[]): Resultado {
  const valores = new Map(delAmbito.map((producto) => [producto, Object.fromEntries(claves.map((clave) => [clave, VALORES[clave](producto, contexto)]))]));
  const de = (producto: Product, clave: ClaveLista) => (valores.get(producto)![clave] ?? []) as Valor[];

  // Todas las opciones del ámbito, con su etiqueta más frecuente (por si un mismo valor llega
  // con distintas mayúsculas o acentos) y cuántos productos del ámbito la tienen.
  const enAmbito = new Map<ClaveLista, Map<string, { etiquetas: Map<string, number>; total: number }>>();
  for (const clave of claves) {
    const porSlug = new Map<string, { etiquetas: Map<string, number>; total: number }>();
    for (const producto of delAmbito) {
      for (const valor of de(producto, clave)) {
        const entrada = porSlug.get(valor.slug) ?? { etiquetas: new Map(), total: 0 };
        entrada.etiquetas.set(valor.etiqueta, (entrada.etiquetas.get(valor.etiqueta) ?? 0) + 1);
        entrada.total++;
        porSlug.set(valor.slug, entrada);
      }
    }
    enAmbito.set(clave, porSlug);
  }
  const etiquetaDe = (clave: ClaveLista, slug: string) =>
    [...enAmbito.get(clave)!.get(slug)!.etiquetas].sort((a, b) => b[1] - a[1])[0][0];

  // Solo cuentan los valores que existen en el ámbito y los grupos que se ofrecen aquí.
  const filtros = sinFiltros();
  for (const clave of claves) filtros.listas[clave] = pedidos.listas[clave].filter((slug) => enAmbito.get(clave)!.has(slug));
  const precios = delAmbito.map((producto) => producto.price).filter((precio): precio is number => precio !== null);
  const precio = precios.length ? { min: Math.floor(Math.min(...precios)), max: Math.ceil(Math.max(...precios)) } : null;
  if (precio) filtros.precio = pedidos.precio;
  filtros.pagina = pedidos.pagina;

  // Un producto pasa si cumple cada grupo con algo marcado (dentro de un grupo, cualquiera de
  // sus valores). excepto deja fuera un grupo: así se cuentan sus opciones.
  const pasa = (producto: Product, excepto?: ClaveLista | "precio") =>
    claves.every((clave) => {
      const marcados = filtros.listas[clave];
      return clave === excepto || marcados.length === 0 || de(producto, clave).some((valor) => marcados.includes(valor.slug));
    }) &&
    (excepto === "precio" ||
      ((filtros.precio.min === null || (producto.price !== null && producto.price >= filtros.precio.min)) &&
        (filtros.precio.max === null || (producto.price !== null && producto.price <= filtros.precio.max))));

  const ordenCategorias = new Map(contexto.categorias.map((categoria, indice) => [categoria.slug, indice]));
  const grupos: Grupo[] = [];
  for (const clave of claves) {
    const opcionesAmbito = enAmbito.get(clave)!;
    // Un grupo que no puede acotar nada (una sola opción que tienen todos) no se muestra.
    const acota = opcionesAmbito.size > 1 || [...opcionesAmbito.values()].some((opcion) => opcion.total < delAmbito.length);
    if (opcionesAmbito.size === 0 || (!acota && filtros.listas[clave].length === 0)) continue;

    const cantidades = new Map<string, number>();
    for (const producto of delAmbito) {
      if (!pasa(producto, clave)) continue;
      for (const valor of de(producto, clave)) cantidades.set(valor.slug, (cantidades.get(valor.slug) ?? 0) + 1);
    }
    // Sin opciones a cero ni deshabilitadas: una marcada se queda, para poder desmarcarla.
    const opciones = [...opcionesAmbito.keys()]
      .map((slug) => ({
        slug,
        etiqueta: etiquetaDe(clave, slug),
        cantidad: cantidades.get(slug) ?? 0,
        activa: filtros.listas[clave].includes(slug),
      }))
      .filter((opcion) => opcion.cantidad > 0 || opcion.activa)
      .sort((a, b) =>
        clave === "categoria"
          ? (ordenCategorias.get(a.slug) ?? 0) - (ordenCategorias.get(b.slug) ?? 0)
          : a.etiqueta.localeCompare(b.etiqueta, "es"),
      );
    if (opciones.length) grupos.push({ clave, titulo: TITULOS[clave], opciones });
  }

  const activos: Activo[] = grupos.flatMap((grupo) =>
    grupo.opciones
      .filter((opcion) => opcion.activa)
      .map((opcion) => ({ etiqueta: opcion.etiqueta, filtros: alternar(filtros, grupo.clave, opcion.slug) })),
  );
  if (filtros.precio.min !== null || filtros.precio.max !== null) {
    const texto = [filtros.precio.min, filtros.precio.max].map((valor) => (valor === null ? "…" : `$${valor}`)).join(" – ");
    activos.push({ etiqueta: `Precio: ${texto}`, filtros: conPrecio(filtros, { min: null, max: null }) });
  }

  // A-Z: el único orden mientras no haya otro real. "Destacados" se añadirá cuando exista.
  const productos = delAmbito.filter((producto) => pasa(producto)).sort((a, b) => a.name.localeCompare(b.name, "es"));
  return { productos, filtros, grupos, precio, activos };
}
