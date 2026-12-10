import { GoogleTagManager } from "@next/third-parties/google";
import type { Metadata } from "next";
import { Footer } from "@/components/Footer/Footer";
import { Header } from "@/components/Header/Header";
import { JsonLd } from "@/components/Seo/JsonLd";
import { ConfirmacionProvider } from "@/components/Carrito/Confirmacion";
import { CotizadorProvider } from "@/components/Cotizador/contexto";
import { BotonWhatsApp } from "@/components/WhatsApp/BotonWhatsApp";
import { CotizacionProvider } from "@/lib/cotizacion";
import { organizacion } from "@/lib/jsonld";
import { NOMBRE, OG_RESPALDO, SEPARADOR, SITE } from "@/lib/seo";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/patrones.css";
import "../styles/interacciones.css";
import estilos from "./layout.module.css";
import { albertSans, archivo, raleway } from "../fuentes";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: NOMBRE, template: `%s${SEPARADOR}${NOMBRE}` },
  description:
    "Fabricante de mobiliario para oficina y sillería profesional con sedes en Monterrey y Ciudad de México.",
  // Canonical de la home; cada página define el suyo.
  alternates: { canonical: "/" },
  openGraph: {
    siteName: NOMBRE,
    locale: "es_MX",
    type: "website",
    url: `${SITE}/`,
    // La home y las páginas sin metadataDe comparten con la imagen de respaldo.
    images: [{ url: OG_RESPALDO }],
  },
  twitter: { card: "summary_large_image", images: [OG_RESPALDO] },
};

const GTM_ID = process.env.NEXT_PUBLIC_GTM_ID;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-MX" className={`${raleway.variable} ${albertSans.variable} ${archivo.variable}`}>
      {/* Sin NEXT_PUBLIC_GTM_ID no se carga nada. */}
      {GTM_ID ? <GoogleTagManager gtmId={GTM_ID} /> : null}
      <body>
        {GTM_ID ? (
          <noscript>
            <iframe
              src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`}
              height="0"
              width="0"
              style={{ display: "none", visibility: "hidden" }}
              title="Google Tag Manager"
            />
          </noscript>
        ) : null}
        <JsonLd datos={organizacion()} />
        <CotizacionProvider>
          <CotizadorProvider>
            <ConfirmacionProvider>
              <a href="#contenido" className="sm-saltar">
                Saltar al contenido
              </a>
              <Header />
              <div id="contenido" className={estilos.contenido}>
                {children}
              </div>
              <Footer />
              <BotonWhatsApp />
            </ConfirmacionProvider>
          </CotizadorProvider>
        </CotizacionProvider>
      </body>
    </html>
  );
}
