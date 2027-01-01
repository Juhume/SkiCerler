import { aggregate } from './agregados.mjs';

const maxBytes = 1536;

async function content(req) {
  // Vercel puede haber analizado ya el cuerpo. El servidor local lo lee
  // directamente y deja de acumular en cuanto se alcanza el límite.
  if ('body' in req) {
    const body = req.body;
    if (Buffer.byteLength(JSON.stringify(body)) > maxBytes) return;
    return body;
  }
  const bytes = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > maxBytes) return;
    bytes.push(chunk);
  }
  return JSON.parse(Buffer.concat(bytes).toString('utf8'));
}

// Sólo escritura, también en producción. La lectura del informe utiliza
// otro camino que nunca se publica ni depende de una clave en el juego.
export function receiver(store, limit = 1200) {
  let minute,
    batches = 0;
  return async (req, res) => {
    const reply = (code) => {
      res.writeHead(code, {
        'Cache-Control': 'private, no-store',
        'Cross-Origin-Resource-Policy': 'same-origin',
      });
      res.end();
    };
    if (req.method !== 'POST') return reply(405);
    const h = req.headers;
    if (
      !h.host ||
      !['https://' + h.host, 'http://' + h.host].includes(h.origin) ||
      (h['sec-fetch-site'] && h['sec-fetch-site'] !== 'same-origin')
    )
      return reply(403);
    if (h['sec-gpc'] === '1' || h.dnt === '1') return reply(204);
    if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(h['content-type'] || '')) return reply(415);
    if (Number(h['content-length']) > maxBytes) return reply(413);
    const now = Date.now();
    const slot = Math.floor(now / 60000);
    if (minute !== slot) {
      minute = slot;
      batches = 0;
    }
    // Cota por proceso. No mantener direcciones IP ni identificadores.
    if (++batches > limit) return reply(429);
    let counters;
    try {
      const body = await content(req);
      if (body === undefined) return reply(413);
      counters = aggregate(body, now);
    } catch {
      return reply(400);
    }
    if (!counters) return reply(400);
    if (!store) return reply(503);
    try {
      await store.add(counters, now);
      return reply(204);
    } catch {
      return reply(503);
    }
  };
}
