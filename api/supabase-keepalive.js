/* ==========================================================================
   ENDPOINT ANTI-PAUSA SUPABASE FREE ($0 · SOLO LECTURA)
   Ruta en Vercel: /api/supabase-keepalive
   Ejecuta una lectura mínima (1 fila en app_settings) para evitar que
   Supabase pause el proyecto gratuito tras 7 días de inactividad.
   ========================================================================== */

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const supabaseUrl = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  ).replace(/\/+$/, '');

  const supabaseKey =
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    '';

  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({
      ok: false,
      error: 'Variables SUPABASE_URL / SUPABASE_ANON_KEY no configuradas en Vercel.',
    });
  }

  const startedAt = Date.now();
  try {
    const pingUrl = `${supabaseUrl}/rest/v1/app_settings?select=key&limit=1`;
    const response = await fetch(pingUrl, {
      method: 'GET',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        Accept: 'application/json',
      },
    });

    const elapsedMs = Date.now() - startedAt;
    if (!response.ok) {
      return res.status(502).json({
        ok: false,
        status: response.status,
        elapsedMs,
        timestamp: new Date().toISOString(),
      });
    }

    return res.status(200).json({
      ok: true,
      service: 'TOTAL TENIS · Supabase Keepalive',
      status: 'alive',
      elapsedMs,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || 'Error consultando Supabase',
      timestamp: new Date().toISOString(),
    });
  }
}
