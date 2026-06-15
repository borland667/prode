/**
 * Scoring engine for the Prode World Cup prediction game
 *
 * Scoring rules:
 * Group Stage:
 *   - 4pts: both teams in correct positions (1st and 2nd)
 *   - 3pts: both teams correct but inverted positions
 *   - 2pts: one team correct position
 *   - 1pt: one team correct but wrong position
 *
 * Knockout Rounds:
 *   - Points are driven by the tournament's round configuration
 *   - For the classic Prode mode, rounds increase linearly by +2
 *   - A knockout match is *unscoreable* when the user's stored
 *     `predictedWinner` is a team that did not actually play in that
 *     match (typically because their upstream group placement turned
 *     out wrong and corrected seeding routed different teams into the
 *     slot). Unscoreable matches add zero to the user's earned score
 *     AND zero to their maximum-possible score — the user is neither
 *     rewarded nor penalised for a pick they could not have made
 *     correctly. The forfeited points are tracked separately so
 *     callers can report a per-user effective max.
 */

/**
 * Calculate score for a group stage prediction
 * @param {Object} prediction - Predicted {first, second} team IDs
 * @param {Object} result - Actual {first, second} team IDs from results
 * @returns {number} Points earned (0-4)
 */
function scoreGroupPrediction(prediction, result) {
  if (!prediction || !result) {
    return 0;
  }

  const { first: predFirst, second: predSecond } = prediction;
  const { first: resultFirst, second: resultSecond } = result;

  if (predFirst === resultFirst && predSecond === resultSecond) {
    return 4;
  }

  if (predFirst === resultSecond && predSecond === resultFirst) {
    return 3;
  }

  if (predFirst === resultFirst || predSecond === resultSecond) {
    return 2;
  }

  if (predFirst === resultSecond || predSecond === resultFirst) {
    return 1;
  }

  return 0;
}

/**
 * Calculate score for a knockout match prediction.
 *
 * Returns an object so callers can distinguish "wrong pick" (score 0,
 * scoreable true, maxPoints = pointsPerCorrect) from "skipped because
 * the picked team did not even play" (score 0, scoreable false,
 * maxPoints 0).
 *
 * `actualParticipants` is optional. When omitted (or empty), the
 * scoring falls back to the legacy literal-compare behaviour and
 * treats the match as scoreable; this keeps tests and any caller that
 * does not have participant data working.
 *
 * @param {string} predictedWinner - Predicted winner team ID
 * @param {string} actualWinner - Actual winner team ID
 * @param {number} pointsPerCorrect - Points for correct prediction in this round
 * @param {Array<string>} [actualParticipants] - Team IDs of the two teams that actually played the match
 * @returns {{ score: number, scoreable: boolean, maxPoints: number }}
 */
function scoreKnockoutPrediction(predictedWinner, actualWinner, pointsPerCorrect, actualParticipants) {
  if (!predictedWinner || !actualWinner) {
    return { score: 0, scoreable: false, maxPoints: 0 };
  }

  const participants = Array.isArray(actualParticipants)
    ? actualParticipants.filter(Boolean)
    : [];

  if (participants.length > 0 && !participants.includes(predictedWinner)) {
    return { score: 0, scoreable: false, maxPoints: 0 };
  }

  const score = predictedWinner === actualWinner ? pointsPerCorrect : 0;
  return {
    score,
    scoreable: true,
    maxPoints: pointsPerCorrect,
  };
}

/**
 * Calculate total score for a user in a tournament
 * @param {Array} groupPredictions - Array of group predictions {groupId, predictions}
 * @param {Array} groupResults - Array of group results {groupId, first, second}
 * @param {Array} knockoutPredictions - Array of knockout predictions {matchId, predictedWinner}
 * @param {Array} knockoutMatches - Array of knockout matches with results
 *   `{id, winner, round, selectedHomeTeamId?, selectedAwayTeamId?}`
 *   When the optional participant fields are present, the participant-skip
 *   rule from `scoreKnockoutPrediction` is applied.
 * @param {Map} roundPointsMap - Map of round names to points per correct for the tournament
 * @returns {Object} {groupScore, knockoutScore, totalScore, roundBreakdown, forfeitedKnockoutPoints}
 */
function calculateTotalScore(
  groupPredictions,
  groupResults,
  knockoutPredictions,
  knockoutMatches,
  roundPointsMap
) {
  let groupScore = 0;
  let knockoutScore = 0;
  let forfeitedKnockoutPoints = 0;
  const roundBreakdown = {};

  if (groupPredictions && groupResults) {
    groupPredictions.forEach((pred) => {
      const result = groupResults.find((r) => r.groupId === pred.groupId);
      if (result && pred.predictions) {
        groupScore += scoreGroupPrediction(pred.predictions, {
          first: result.first,
          second: result.second,
        });
      }
    });
  }

  roundBreakdown.group_stage = groupScore;

  if (knockoutPredictions && knockoutMatches) {
    knockoutPredictions.forEach((pred) => {
      const match = knockoutMatches.find((m) => m.id === pred.matchId);
      if (match && match.winner) {
        const pointsPerCorrect = roundPointsMap.get(match.round) || 0;
        const participants = [match.selectedHomeTeamId, match.selectedAwayTeamId].filter(Boolean);
        const { score, scoreable } = scoreKnockoutPrediction(
          pred.predictedWinner,
          match.winner,
          pointsPerCorrect,
          participants
        );
        knockoutScore += score;
        roundBreakdown[match.round] = (roundBreakdown[match.round] || 0) + score;
        if (!scoreable) {
          // The user's stored pick is not eligible for this match (either
          // empty, or for a team that did not actually play it). Track
          // the forfeited maximum so callers can subtract it from the
          // tournament-wide max-possible when reporting a per-user cap.
          forfeitedKnockoutPoints += pointsPerCorrect;
        }
      }
    });
  }

  return {
    groupScore,
    knockoutScore,
    totalScore: groupScore + knockoutScore,
    roundBreakdown,
    forfeitedKnockoutPoints,
  };
}

module.exports = {
  scoreGroupPrediction,
  scoreKnockoutPrediction,
  calculateTotalScore,
};
