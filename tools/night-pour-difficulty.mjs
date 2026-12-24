import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import gameLoader from '../test/load-core.js';
import { canonicalKey, gradeDifficulty, verifySolvable } from './sortLevelGen.mjs';

const seeds = Array.from({ length: 32 }, (_, index) => index + 1);
const referenceBudget = 20_000;
const fixture = new URL('../test/fixtures/night-pour-difficulty.json', import.meta.url);

function distribution(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const atPercentile = (p) => sorted[Math.ceil(sorted.length * p) - 1] ?? null;
  return { min: sorted[0] ?? null, median: atPercentile(0.5), p90: atPercentile(0.9), max: sorted.at(-1) ?? null };
}

export function measureNightPour() {
  const { CAPACITY, generateRack, mulberry32, solve, stageShape } = gameLoader.loadCore();
  const stages = [];
  const referenceByRack = new Map();
  for (let stage = 1; stage <= 30; stage++) {
    const shape = stageShape(stage);
    const gameBudget = shape.colors >= 7 ? 20_000 : 40_000;
    const gameMoves = [];
    const referenceMoves = [];
    const actualEmptyVials = [];
    const witnessLengths = [];
    const grades = { easy: 0, medium: 0, hard: 0, exhausted: 0, unsolvable: 0 };
    let gameExhausted = 0;
    let gameUnsolvable = 0;
    let disagreements = 0;

    for (const seed of seeds) {
      const rack = generateRack(stage, mulberry32(seed));
      const game = rack.parProven ? { status: 'solved', moves: rack.par } : solve(rack.tubes, gameBudget);
      const key = canonicalKey(rack.tubes);
      let reference = referenceByRack.get(key);
      if (!reference) {
        reference = verifySolvable(rack.tubes, { capacity: CAPACITY, maxNodes: referenceBudget });
        referenceByRack.set(key, reference);
      }
      actualEmptyVials.push(rack.tubes.filter((tube) => !tube.length).length);
      witnessLengths.push(rack.solution.length);
      const minimum = rack.parProven ? rack.par : game.moves?.length;
      if (game.status === 'solved') gameMoves.push(minimum);
      if (game.status === 'limit') gameExhausted++;
      if (game.status === 'unsolvable') gameUnsolvable++;
      if (reference.solvable) referenceMoves.push(reference.minMoves);
      grades[reference.exhaustedBudget ? 'exhausted' : gradeDifficulty(reference)]++;
      if (game.status === 'solved' && reference.solvable && minimum !== reference.minMoves) {
        disagreements++;
      }
    }

    stages.push({
      stage,
      colors: shape.colors,
      configuredEmptyVials: shape.empties,
      actualEmptyVials: distribution(actualEmptyVials),
      configuredScrambleSteps: shape.steps,
      witnessLength: distribution(witnessLengths),
      game: {
        budget: gameBudget,
        minMoves: distribution(gameMoves),
        exhaustedShare: gameExhausted / seeds.length,
        unsolvable: gameUnsolvable,
      },
      reference: {
        minMoves: distribution(referenceMoves),
        exhaustedShare: grades.exhausted / seeds.length,
        grades,
      },
      disagreements,
    });
  }
  return { schemaVersion: 1, seeds, referenceBudget, stages };
}

export function readNightPourFixture() {
  return JSON.parse(readFileSync(fixture, 'utf8'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const output = JSON.stringify(measureNightPour(), null, 2) + '\n';
  if (process.argv.includes('--write')) writeFileSync(fixture, output);
  else process.stdout.write(output);
}
