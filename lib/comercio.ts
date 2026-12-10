// Interruptor de la venta en línea. Con NEXT_PUBLIC_COMMERCE_ENABLED=true el carrito muestra
// "Comprar" (checkout de Shopify) y el header el acceso a "Mi cuenta". Apagado, el carrito solo
// termina en cotización. Es NEXT_PUBLIC_: se resuelve al compilar, en servidor y en cliente.
export const COMERCIO = process.env.NEXT_PUBLIC_COMMERCE_ENABLED === "true";

// Cuenta de cliente de Shopify (la página de cuentas de la tienda). Sin ella no hay icono aunque
// el comercio esté encendido.
export const URL_CUENTA = process.env.NEXT_PUBLIC_SHOPIFY_CUENTA_URL?.trim() || null;
