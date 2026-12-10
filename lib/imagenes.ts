// Las fotos de la API de Sedie llegan ya optimizadas en WebP desde Supabase. Pasarlas por el
// optimizador de Vercel solo gasta transformaciones del plan, así que se sirven tal cual
// (unoptimized en next/image). Las locales de /media siguen optimizadas.
const ORIGEN_SUPABASE = "https://xudiivbanplpsdpiskln.supabase.co/";

export const sinOptimizar = (src: string) => src.startsWith(ORIGEN_SUPABASE);
