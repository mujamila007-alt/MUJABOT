import { sendJson } from '../../imageShared.js';

const IMAGE_MODEL_HINTS = /image|imagen|dall[-_ ]?e|flux|seedream|stable[-_ ]?diffusion|sdxl|nano[-_ ]?banana|gpt-image/i;

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method tidak didukung.' });

  const nexrouterKey = process.env.NEXROUTER_API_KEY;
  let nexrouterModels = [];
  let nexrouterCatalogReachable = false;

  // Read model IDs server-side so the browser never receives the NexRouter secret.
  if (nexrouterKey) {
    try {
      const response = await fetch('https://api.nexrouter.ai/v1/models', {
        headers: { Authorization: `Bearer ${nexrouterKey}` },
        signal: AbortSignal.timeout(8000),
      });
      const payload = await response.json().catch(() => ({}));
      if (response.ok && Array.isArray(payload.data)) {
        nexrouterCatalogReachable = true;
        nexrouterModels = payload.data
          .map((item) => typeof item?.id === 'string' ? item.id : '')
          .filter((id) => id && IMAGE_MODEL_HINTS.test(id))
          .slice(0, 100);
      }
    } catch {
      // A configured key remains marked KEY SET; an unavailable model catalog
      // simply means the user can enter an image model ID manually.
    }
  }

  return sendJson(res, 200, {
    providers: {
      fal: Boolean(process.env.FAL_KEY),
      replicate: Boolean(process.env.REPLICATE_API_TOKEN),
      huggingface: Boolean(process.env.HUGGINGFACE_API_TOKEN),
      nexrouter: Boolean(nexrouterKey),
      nexabot: Boolean(process.env.NEXA_API_KEY),
      gemini: Boolean(process.env.GEMINI_API_KEY),
    },
    nexrouterModels,
    nexrouterCatalogReachable,
    note: 'Status menunjukkan keberadaan secret di environment server, bukan validitas token, saldo, atau ketersediaan setiap model.',
  });
}
