-- Adds Score.forfeitedKnockoutPoints to track the max-possible points that
-- a user has skipped over because their stored knockout pick is for a team
-- that did not actually play the match (corrected group seeding routed
-- different teams into the bracket slot). See api/scoring.cjs.
ALTER TABLE "Score"
ADD COLUMN IF NOT EXISTS "forfeitedKnockoutPoints" INTEGER NOT NULL DEFAULT 0;
