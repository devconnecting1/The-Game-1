/**
 * Compila todo o Luau que vai dentro do .rbxlx com o compilador oficial (luau-compile).
 * O Roblox só mostra um erro de sintaxe no aparelho do jogador; aqui ele aparece antes
 * de juntar e antes de publicar.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInitialKingdomState } from '../src/game/kingdomState.ts';
import { buildKingshotRbxlx } from '../src/game/rbxlxBuilder.ts';

const dir = mkdtempSync(join(tmpdir(), 'luau-'));

/** null quando compila; senão, a mensagem do compilador. */
function compile(name: string, source: string): string | null {
  const file = join(dir, `${name}.luau`);
  writeFileSync(file, source);
  try {
    execFileSync('luau-compile', ['--binary', file], { stdio: ['ignore', 'ignore', 'pipe'] });
    return null;
  } catch (error) {
    const { code, stderr } = error as { code?: string; stderr?: Buffer };
    if (code === 'ENOENT') throw new Error('luau-compile não está no PATH.', { cause: error });
    return String(stderr ?? error).trim();
  }
}

function unescapeXml(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Cada script do arquivo, com o nome que aparece no console do Roblox. */
function scriptsIn(xml: string): Array<{ name: string; source: string }> {
  return [...xml.matchAll(/<ProtectedString name="Source">([\s\S]*?)<\/ProtectedString>/g)].map(
    (match) => {
      const before = xml.slice(0, match.index);
      const names = [...before.matchAll(/<string name="Name">([^<]*)<\/string>/g)];
      return { name: names.at(-1)?.[1] ?? 'SemNome', source: unescapeXml(match[1]) };
    }
  );
}

// Sem isto, um jeito errado de chamar o compilador deixaria tudo "passar"
if (compile('quebrado', 'return "linha\ncortada"\n') === null) {
  console.error('::error::O compilador aceitou um script quebrado: a checagem não está valendo.');
  process.exit(1);
}

let failures = 0;
for (const stage of ['starter', 'expanded'] as const) {
  const scripts = scriptsIn(buildKingshotRbxlx(createInitialKingdomState(stage)));
  if (scripts.length < 7) {
    console.error(`::error::Só ${scripts.length} scripts encontrados no .rbxlx.`);
    process.exit(1);
  }
  for (const { name, source } of scripts) {
    const error = compile(`${stage}-${name}`, source);
    if (error) {
      failures += 1;
      console.error(`::error::${name} não compila: ${error}`);
    } else {
      console.log(`ok ${stage} ${name} (${source.length} caracteres)`);
    }
  }
}
if (failures > 0) process.exit(1);
