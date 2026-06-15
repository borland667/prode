import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  scoreGroupPrediction,
  scoreKnockoutPrediction,
  calculateTotalScore,
} = require('../api/scoring.cjs');

test('scoreGroupPrediction returns expected scores for classic prode outcomes', () => {
  assert.equal(
    scoreGroupPrediction({ first: 'ARG', second: 'GER' }, { first: 'ARG', second: 'GER' }),
    4
  );
  assert.equal(
    scoreGroupPrediction({ first: 'GER', second: 'ARG' }, { first: 'ARG', second: 'GER' }),
    3
  );
  assert.equal(
    scoreGroupPrediction({ first: 'ARG', second: 'BRA' }, { first: 'ARG', second: 'GER' }),
    2
  );
  assert.equal(
    scoreGroupPrediction({ first: 'BRA', second: 'ARG' }, { first: 'ARG', second: 'GER' }),
    1
  );
  assert.equal(
    scoreGroupPrediction({ first: 'BRA', second: 'FRA' }, { first: 'ARG', second: 'GER' }),
    0
  );
});

test('scoreKnockoutPrediction awards round points only for correct winners', () => {
  assert.deepEqual(scoreKnockoutPrediction('ARG', 'ARG', 6), {
    score: 6,
    scoreable: true,
    maxPoints: 6,
  });
  assert.deepEqual(scoreKnockoutPrediction('BRA', 'ARG', 6), {
    score: 0,
    scoreable: true,
    maxPoints: 6,
  });
  assert.deepEqual(scoreKnockoutPrediction('', 'ARG', 6), {
    score: 0,
    scoreable: false,
    maxPoints: 0,
  });
});

test('scoreKnockoutPrediction skips matches whose actual participants do not include the picked team', () => {
  // User picked ARG but the corrected seeding placed KOR and HAI in this
  // bracket slot. ARG never played → the match is unscoreable.
  assert.deepEqual(scoreKnockoutPrediction('ARG', 'KOR', 6, ['KOR', 'HAI']), {
    score: 0,
    scoreable: false,
    maxPoints: 0,
  });

  // Picked team did play and won.
  assert.deepEqual(scoreKnockoutPrediction('KOR', 'KOR', 6, ['KOR', 'HAI']), {
    score: 6,
    scoreable: true,
    maxPoints: 6,
  });

  // Picked team did play but lost.
  assert.deepEqual(scoreKnockoutPrediction('HAI', 'KOR', 6, ['KOR', 'HAI']), {
    score: 0,
    scoreable: true,
    maxPoints: 6,
  });

  // Empty participants array falls back to legacy literal-compare behaviour.
  assert.deepEqual(scoreKnockoutPrediction('ARG', 'ARG', 6, []), {
    score: 6,
    scoreable: true,
    maxPoints: 6,
  });
});

test('calculateTotalScore aggregates group and knockout scores with a round breakdown', () => {
  const score = calculateTotalScore(
    [
      { groupId: 'A', predictions: { first: 'ARG', second: 'GER' } },
      { groupId: 'B', predictions: { first: 'BRA', second: 'ESP' } },
    ],
    [
      { groupId: 'A', first: 'ARG', second: 'GER' },
      { groupId: 'B', first: 'ESP', second: 'BRA' },
    ],
    [
      { matchId: 'm1', predictedWinner: 'ARG' },
      { matchId: 'm2', predictedWinner: 'ESP' },
    ],
    [
      { id: 'm1', winner: 'ARG', round: 'quarter_finals' },
      { id: 'm2', winner: 'FRA', round: 'semi_finals' },
    ],
    new Map([
      ['quarter_finals', 6],
      ['semi_finals', 8],
    ])
  );

  assert.deepEqual(score, {
    groupScore: 7,
    knockoutScore: 6,
    totalScore: 13,
    forfeitedKnockoutPoints: 0,
    roundBreakdown: {
      group_stage: 7,
      quarter_finals: 6,
      semi_finals: 0,
    },
  });
});

test('calculateTotalScore forfeits points when the picked team did not play the knockout match', () => {
  // User's group placement for Group A was wrong: they predicted ARG = 1A
  // and so picked ARG to win the R16 match in slot 1A vs 2B. The corrected
  // seeding routed KOR and HAI into that slot, KOR won. ARG never played.
  // → match scored as: score 0, scoreable false, forfeits the 6 round pts.
  // The semi-finals match has KOR in it and the user picked KOR, so it
  // scores normally (0 because FRA actually won).
  const score = calculateTotalScore(
    [
      { groupId: 'A', predictions: { first: 'ARG', second: 'GER' } },
    ],
    [
      { groupId: 'A', first: 'KOR', second: 'GER' },
    ],
    [
      { matchId: 'r16', predictedWinner: 'ARG' },
      { matchId: 'sf', predictedWinner: 'KOR' },
    ],
    [
      {
        id: 'r16',
        winner: 'KOR',
        round: 'round_of_16',
        selectedHomeTeamId: 'KOR',
        selectedAwayTeamId: 'HAI',
      },
      {
        id: 'sf',
        winner: 'FRA',
        round: 'semi_finals',
        selectedHomeTeamId: 'KOR',
        selectedAwayTeamId: 'FRA',
      },
    ],
    new Map([
      ['round_of_16', 6],
      ['semi_finals', 12],
    ])
  );

  assert.deepEqual(score, {
    // Group score: predicted (ARG, GER) vs actual (KOR, GER) → 2 (GER 2nd).
    groupScore: 2,
    // r16 skipped (ARG not in match), sf scored wrong → 0.
    knockoutScore: 0,
    totalScore: 2,
    // r16 was 6pts that the user could not earn nor lose.
    forfeitedKnockoutPoints: 6,
    roundBreakdown: {
      group_stage: 2,
      round_of_16: 0,
      semi_finals: 0,
    },
  });
});
