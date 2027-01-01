import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildKingshotScreenLuau,
  getScreenFrame,
  PIXEL_RING,
  SCREEN_TIMINGS,
} from './screenTransition';

const { enterMs, minCoveredMs, exitMs, maxCoveredMs } = SCREEN_TIMINGS;

test('a transição cobre a tela antes de deixar trocar a cena', () => {
  assert.equal(getScreenFrame(0, null).shouldSwap, false);
  const entrando = getScreenFrame(enterMs - 1, null);
  assert.equal(entrando.phase, 'entering');
  assert.equal(entrando.shouldSwap, false);

  const coberta = getScreenFrame(enterMs, null);
  assert.equal(coberta.phase, 'covered');
  assert.equal(coberta.opacity, 1);
  assert.equal(coberta.shouldSwap, true);
});

test('só revela com a cena pronta e depois do tempo mínimo', () => {
  // Cena pronta na hora: espera o mínimo de meio segundo
  const pronta = enterMs + 10;
  assert.equal(getScreenFrame(enterMs + minCoveredMs - 1, pronta).phase, 'covered');
  assert.equal(getScreenFrame(enterMs + minCoveredMs + 1, pronta).phase, 'exiting');
  assert.equal(getScreenFrame(enterMs + minCoveredMs + exitMs, pronta).phase, 'done');

  // Cena demorada: continua coberta até ficar pronta
  assert.equal(getScreenFrame(3000, null).phase, 'covered');
  assert.equal(getScreenFrame(3000, null).progress, 0.94);
  assert.equal(getScreenFrame(3001, 3000).phase, 'exiting');

  // Nunca prende o jogador para sempre
  assert.equal(getScreenFrame(enterMs + maxCoveredMs + exitMs, null).phase, 'done');
});

test('o Roblox usa o mesmo desenho e os mesmos tempos', () => {
  const luau = buildKingshotScreenLuau();
  for (const linha of PIXEL_RING) assert.ok(luau.includes(`"${linha}"`));
  assert.ok(luau.includes(`local MIN_COVERED = ${minCoveredMs / 1000}`));
  assert.ok(luau.includes(`local FADE_IN = ${enterMs / 1000}`));
  assert.ok(luau.includes('Color3.fromRGB(22, 22, 22)'));
});
