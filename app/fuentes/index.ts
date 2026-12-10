import localFont from "next/font/local";

// Las tres fuentes del sitio, declaradas una sola vez para los dos layouts raíz ((sitio) y social).
// Van alojadas en el repo con next/font/local: con next/font/google, Turbopack descarga de Google
// el CSS y los archivos en cada build sin caché, y un build así falló en Vercel al resolver los
// archivos de Archivo ("next/font/google queries have exactly one entry"). Ahora el build no
// depende de la red.
// Son los mismos archivos que servía next/font/google (el subconjunto latin, el único que se pedía),
// con el mismo unicode-range (el de latin). next/font exige literales, así que el rango se repite. Cada uno es una fuente variable: un solo archivo cubre los pesos.

// Raleway iba completa (100-900). Albert Sans y Archivo, con los pesos 200-600 del sitio actual:
// un rango 200 600 elige el mismo grosor que las cinco caras sueltas de antes, incluido el
// negrito por defecto (700), que se queda en 600.
export const raleway = localFont({
  src: "./raleway-latin.woff2",
  variable: "--font-raleway",
  weight: "100 900",
  style: "normal",
  display: "swap",
  declarations: [{ prop: "unicode-range", value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" }],
});

export const albertSans = localFont({
  src: "./albert-sans-latin.woff2",
  variable: "--font-albert-sans",
  weight: "200 600",
  style: "normal",
  display: "swap",
  declarations: [{ prop: "unicode-range", value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" }],
});

export const archivo = localFont({
  src: "./archivo-latin.woff2",
  variable: "--font-archivo",
  weight: "200 600",
  style: "normal",
  display: "swap",
  declarations: [
    { prop: "font-stretch", value: "100%" },
    { prop: "unicode-range", value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" },
  ],
});
