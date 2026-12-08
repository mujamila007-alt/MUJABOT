import { sendJson } from '../server/imageShared.js';
import generate from '../server/apiHandlers/image/generate.js';
import huggingface from '../server/apiHandlers/image/huggingface.js';
import nexrouter from '../server/apiHandlers/image/nexrouter.js';
import poll from '../server/apiHandlers/image/poll.js';
import providers from '../server/apiHandlers/image/providers.js';

// All existing /api/image/* URLs are rewritten to this single function.
// Keeping the handlers in /server prevents Vercel from counting them as
// separate Serverless Functions on the Hobby plan.
export const config = { maxDuration: 60 };

const handlers = { generate, huggingface, nexrouter, poll, providers };

function resolveHandler(req) {
  const queryHandler = req.query?.handler;
  if (typeof queryHandler === 'string' && handlers[queryHandler]) return queryHandler;

  // Fallback for local/dev requests where the original path is not rewritten.
  try {
    const pathname = new URL(req.url || '/', `http://${req.headers?.host || 'localhost'}`).pathname;
    const match = pathname.match(/^\/api\/image\/([^/]+)\/?$/);
    if (match && handlers[match[1]]) return match[1];
  } catch {
    // Invalid URL falls through to the normal 404 response.
  }
  return null;
}

export default async function handler(req, res) {
  const action = resolveHandler(req);
  if (!action) return sendJson(res, 404, { error: 'Endpoint gambar tidak ditemukan.' });
  return handlers[action](req, res);
}
