// Pure, side-effect-free helpers that decide which predictions are still
// editable at a given moment in time. Used both server-side (to filter the
// payload of a prediction save) and in serializers (so the API can tell the
// frontend which matches and groups should render as read-only).
//
// Locking is strictly per-match. A match locks once its kickoff has passed
// or an admin has flipped `predictionsClosed` on it; a group's 1°/2°/3°
// placement card locks only once *every* one of its group-stage matches
// has locked — so users can keep refining their placement picks as the
// matchdays unfold, right up until the final match of the group kicks off.

function toDate(value) {
  if (!value) {
    return null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isMatchPredictionLocked(match, now) {
  if (match?.predictionsClosed === true) {
    return true;
  }
  const kickoff = toDate(match?.matchDate);
  if (!kickoff) {
    return false;
  }
  const moment = toDate(now) || new Date();
  return kickoff.getTime() <= moment.getTime();
}

function getGroupStageMatches(rounds) {
  for (const round of rounds || []) {
    if (round?.name === 'group_stage') {
      return round.matches || [];
    }
  }
  return [];
}

function buildGroupCodeIndex(groups) {
  const codeToGroupId = new Map();
  for (const group of groups || []) {
    for (const team of group?.teams || []) {
      if (team?.code) {
        codeToGroupId.set(team.code, group.id);
      }
    }
  }
  return codeToGroupId;
}

// A group's 1°/2°/3° placement prediction stays open while at least one
// group-stage match between two of its teams is still editable. The group
// locks only once *every* such match has kicked off or been manually
// closed by an admin — i.e. when the final group match begins. A group
// with no scheduled group-stage matches in the payload stays open.
function isGroupPredictionLocked({ groupId, groupStageMatches, codeToGroupId, now }) {
  const moment = toDate(now) || new Date();
  let sawMatchForGroup = false;
  for (const match of groupStageMatches || []) {
    const homeGroupId = match?.homeLabel ? codeToGroupId.get(match.homeLabel) : null;
    const awayGroupId = match?.awayLabel ? codeToGroupId.get(match.awayLabel) : null;
    if (homeGroupId !== groupId && awayGroupId !== groupId) {
      continue;
    }
    sawMatchForGroup = true;
    if (!isMatchPredictionLocked(match, moment)) {
      return false;
    }
  }
  return sawMatchForGroup;
}

function buildLockState({ rounds, groups, now } = {}) {
  const moment = toDate(now) || new Date();
  const groupStageMatches = getGroupStageMatches(rounds);
  const codeToGroupId = buildGroupCodeIndex(groups);

  const lockedMatchIds = new Set();
  for (const round of rounds || []) {
    for (const match of round?.matches || []) {
      if (isMatchPredictionLocked(match, moment)) {
        lockedMatchIds.add(match.id);
      }
    }
  }

  const lockedGroupIds = new Set();
  for (const group of groups || []) {
    if (
      isGroupPredictionLocked({
        groupId: group.id,
        groupStageMatches,
        codeToGroupId,
        now: moment,
      })
    ) {
      lockedGroupIds.add(group.id);
    }
  }

  return { lockedMatchIds, lockedGroupIds, now: moment };
}

module.exports = {
  buildLockState,
  isMatchPredictionLocked,
  isGroupPredictionLocked,
  getGroupStageMatches,
  buildGroupCodeIndex,
};
