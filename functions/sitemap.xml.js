// Peta situs dinamis: beranda, kategori, dan semua karya yang tayang beserta gambarnya.
import { sitemapXml } from './_lib/seo.js';

export async function onRequestGet({ env }) {
  return new Response(await sitemapXml(env), {
    headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  });
}
