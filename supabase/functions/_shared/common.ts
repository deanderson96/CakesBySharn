import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.120.1';
export const cors = {
  'Access-Control-Allow-Origin': 'https://www.cakesbysharn.co.uk',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff'
};
export const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
export const db = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
// Match CORS to the requesting production origin, rather than the obsolete
// GitHub Pages hostname. Never reflect arbitrary origins or use credentials.
const allowedSiteOrigins = new Set([
  'https://www.cakesbysharn.co.uk',
  'https://cakesbysharn.co.uk'
]);
// Optional dedicated staging origin. Never trust all pages.dev tenants.
const preview = Deno.env.get('CAKES_PREVIEW_ORIGIN');
if (preview && /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.pages\.dev$/.test(preview)) {
  allowedSiteOrigins.add(preview);
}
export function withSiteCors(request: Request, response: Response): Response {
  const headers = new Headers(response.headers);
  const origin = request.headers.get('Origin');
  if (origin && allowedSiteOrigins.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
  } else {
    headers.delete('Access-Control-Allow-Origin');
  }
  headers.set('Vary', 'Origin');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}
