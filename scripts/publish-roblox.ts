/**
 * Gera o lugar inicial do reino (.rbxlx) e envia pela Open Cloud do Roblox.
 * Usado pelo workflow "Publicar no Roblox". Com --dry-run só gera o arquivo, sem chaves e sem envio.
 */
import { createInitialKingdomState } from '../src/game/kingdomState.ts';
import { buildKingshotRbxlx } from '../src/game/rbxlxBuilder.ts';

const NUMERIC_ID_RE = /^\d{1,20}$/;

function fail(message: string): never {
  console.error(`::error::${message}`);
  process.exit(1);
}

function requireEnv(name: string): string {
  const value = (process.env[name] || '').trim();
  if (!value)
    fail(`Falta o secret ${name}. Cadastre em Settings > Secrets and variables > Actions.`);
  return value;
}

async function main(): Promise<void> {
  // Sempre o reino inicial, igual ao botão "Publicar no Roblox" do app.
  const xml = buildKingshotRbxlx(createInitialKingdomState('starter'));
  console.log(`Arquivo gerado: ${(Buffer.byteLength(xml) / 1024 / 1024).toFixed(2)} MB.`);

  if (process.argv.includes('--dry-run')) return;

  const apiKey = requireEnv('ROBLOX_API_KEY');
  const universeId = requireEnv('ROBLOX_UNIVERSE_ID');
  const placeId = requireEnv('ROBLOX_PLACE_ID');
  if (!NUMERIC_ID_RE.test(universeId) || !NUMERIC_ID_RE.test(placeId)) {
    fail('ROBLOX_UNIVERSE_ID e ROBLOX_PLACE_ID precisam ter só números.');
  }

  const versionType = process.env.ROBLOX_VERSION_TYPE === 'Saved' ? 'Saved' : 'Published';
  const url = `https://apis.roblox.com/universes/v1/${universeId}/places/${placeId}/versions?versionType=${versionType}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'Content-Type': 'application/xml' },
    body: xml,
  });
  const text = await response.text();

  if (!response.ok) {
    fail(
      `O Roblox recusou (HTTP ${response.status}): ${text.slice(0, 500).replace(/\s+/g, ' ')}. ` +
        'Confira se a chave tem universe-places com Write para este jogo e se os IDs estão certos.',
    );
  }

  const { versionNumber } = JSON.parse(text) as { versionNumber?: number };
  console.log(
    `${versionType === 'Published' ? 'Publicado' : 'Salvo'} no Roblox` +
      (versionNumber ? `, versão ${versionNumber}.` : '.'),
  );
}

main().catch((error: unknown) => {
  fail(error instanceof Error ? error.message : String(error));
});
