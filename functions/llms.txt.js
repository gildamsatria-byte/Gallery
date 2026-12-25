// /llms.txt: ringkasan galeri untuk asisten AI, dibuat dari data karya yang tayang.
import { llmsTxt } from './_lib/seo.js';

export async function onRequestGet({ env }) {
  return new Response(await llmsTxt(env), {
    headers: { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  });
}
