import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { buildKingshotRbxlx } from './src/game/rbxlxBuilder.ts';
import { createInitialKingdomState } from './src/game/kingdomState.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

const app = express();
app.use(express.json({ limit: '1mb' }));

const NUMERIC_ID_RE = /^\d{1,20}$/;
let lastPublishMs = 0;

function getRobloxConfig() {
  const apiKey = (process.env.ROBLOX_API_KEY || '').trim();
  const universeId = (process.env.ROBLOX_UNIVERSE_ID || '').trim();
  const placeId = (process.env.ROBLOX_PLACE_ID || '').trim();
  const validIds = NUMERIC_ID_RE.test(universeId) && NUMERIC_ID_RE.test(placeId);
  return {
    configured: Boolean(apiKey) && validIds,
    hasApiKey: Boolean(apiKey),
    hasValidIds: validIds,
    apiKey,
    universeId,
    placeId,
  };
}

// Public status endpoint — never returns ROBLOX_API_KEY
app.get('/api/roblox/status', (_req, res) => {
  const cfg = getRobloxConfig();
  res.json({
    configured: cfg.configured,
    hasApiKey: cfg.hasApiKey,
    hasValidIds: cfg.hasValidIds,
    universeId: cfg.hasValidIds ? cfg.universeId : null,
    placeId: cfg.hasValidIds ? cfg.placeId : null,
  });
});

// Download generated .rbxlx place directly (always clean starter kingdom!)
app.get('/api/roblox/rbxlx', (_req, res) => {
  const xml = buildKingshotRbxlx(createInitialKingdomState('starter'));
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="Kingshot_Reino.rbxlx"');
  res.send(xml);
});

// Server-side Open Cloud Place Publishing endpoint
app.post('/api/roblox/publish', async (req, res) => {
  const cfg = getRobloxConfig();
  if (!cfg.configured) {
    res.status(400).json({
      ok: false,
      message:
        'Configure ROBLOX_API_KEY, ROBLOX_UNIVERSE_ID e ROBLOX_PLACE_ID no painel Secrets do AI Studio antes de publicar.',
    });
    return;
  }

  const now = Date.now();
  if (now - lastPublishMs < 5000) {
    res.status(429).json({
      ok: false,
      message: 'Aguarde alguns segundos antes de publicar novamente.',
    });
    return;
  }
  lastPublishMs = now;

  try {
    // Always publish the clean starter state matching KingshotServer (never bake preview-only Expandida state!)
    const xml = buildKingshotRbxlx(createInitialKingdomState('starter'));
    const url = `https://apis.roblox.com/universes/v1/${encodeURIComponent(
      cfg.universeId
    )}/places/${encodeURIComponent(cfg.placeId)}/versions?versionType=Published`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'x-api-key': cfg.apiKey,
        'Content-Type': 'application/xml',
      },
      body: xml,
    });

    const text = await response.text();
    let parsed: { versionNumber?: number; message?: string } = {};
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = {};
    }

    if (!response.ok) {
      res.status(response.status).json({
        ok: false,
        status: response.status,
        message:
          parsed.message ||
          `A API do Roblox retornou erro HTTP ${response.status}. Verifique se a chave tem permissão de escrita em Universes/Places para o Universe ID informado.`,
      });
      return;
    }

    res.json({
      ok: true,
      versionNumber: parsed.versionNumber ?? null,
      universeId: cfg.universeId,
      placeId: cfg.placeId,
      message: parsed.versionNumber
        ? `Publicado com sucesso no Roblox! Versão #${parsed.versionNumber}.`
        : 'Publicado com sucesso no Roblox!',
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Falha de rede.';
    res.status(502).json({
      ok: false,
      message: `Não foi possível conectar à API Open Cloud do Roblox: ${detail}`,
    });
  }
});

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kingshot Roblox server listening on http://localhost:${PORT}`);
  });
}

void startServer();
