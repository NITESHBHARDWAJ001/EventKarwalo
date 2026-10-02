-- Teams (people entering together) and judging (rounds, criteria, judges, scores, results).
CREATE TYPE "JudgingStatus" AS ENUM ('DRAFT', 'OPEN', 'CLOSED');

CREATE TABLE "Team" (
  "id"          TEXT NOT NULL,
  "orgId"       TEXT NOT NULL,
  "eventId"     TEXT NOT NULL,
  "subEventId"  TEXT,
  "name"        TEXT NOT NULL,
  "joinCode"    TEXT NOT NULL,
  "capacity"    INTEGER NOT NULL DEFAULT 4,
  "createdById" TEXT,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TeamMember" (
  "id"       TEXT NOT NULL,
  "teamId"   TEXT NOT NULL,
  "eventId"  TEXT NOT NULL,
  "userId"   TEXT NOT NULL,
  "isLeader" BOOLEAN NOT NULL DEFAULT false,
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TeamMember_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "JudgingRound" (
  "id"               TEXT NOT NULL,
  "orgId"            TEXT NOT NULL,
  "eventId"          TEXT NOT NULL,
  "subEventId"       TEXT,
  "name"             TEXT NOT NULL,
  "position"         INTEGER NOT NULL DEFAULT 0,
  "status"           "JudgingStatus" NOT NULL DEFAULT 'DRAFT',
  "criteria"         JSONB NOT NULL DEFAULT '[]',
  "resultsPublished" BOOLEAN NOT NULL DEFAULT false,
  "showComments"     BOOLEAN NOT NULL DEFAULT false,
  "createdAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"        TIMESTAMP(3) NOT NULL,
  CONSTRAINT "JudgingRound_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "JudgingRoundJudge" (
  "id"      TEXT NOT NULL,
  "roundId" TEXT NOT NULL,
  "userId"  TEXT NOT NULL,
  CONSTRAINT "JudgingRoundJudge_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RoundEntry" (
  "id"      TEXT NOT NULL,
  "roundId" TEXT NOT NULL,
  "teamId"  TEXT NOT NULL,
  CONSTRAINT "RoundEntry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Score" (
  "id"        TEXT NOT NULL,
  "roundId"   TEXT NOT NULL,
  "teamId"    TEXT NOT NULL,
  "judgeId"   TEXT NOT NULL,
  "values"    JSONB NOT NULL,
  "comment"   TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Score_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Team_joinCode_key" ON "Team"("joinCode");
CREATE UNIQUE INDEX "Team_eventId_name_key" ON "Team"("eventId", "name");
CREATE INDEX "Team_eventId_idx" ON "Team"("eventId");
CREATE UNIQUE INDEX "TeamMember_teamId_userId_key" ON "TeamMember"("teamId", "userId");
-- One team per person per event.
CREATE UNIQUE INDEX "TeamMember_eventId_userId_key" ON "TeamMember"("eventId", "userId");
CREATE INDEX "JudgingRound_eventId_position_idx" ON "JudgingRound"("eventId", "position");
CREATE UNIQUE INDEX "JudgingRoundJudge_roundId_userId_key" ON "JudgingRoundJudge"("roundId", "userId");
CREATE INDEX "JudgingRoundJudge_userId_idx" ON "JudgingRoundJudge"("userId");
CREATE UNIQUE INDEX "RoundEntry_roundId_teamId_key" ON "RoundEntry"("roundId", "teamId");
CREATE UNIQUE INDEX "Score_roundId_teamId_judgeId_key" ON "Score"("roundId", "teamId", "judgeId");

ALTER TABLE "Team" ADD CONSTRAINT "Team_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "JudgingRound" ADD CONSTRAINT "JudgingRound_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "JudgingRoundJudge" ADD CONSTRAINT "JudgingRoundJudge_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "JudgingRound"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "JudgingRoundJudge" ADD CONSTRAINT "JudgingRoundJudge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoundEntry" ADD CONSTRAINT "RoundEntry_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "JudgingRound"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoundEntry" ADD CONSTRAINT "RoundEntry_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Score" ADD CONSTRAINT "Score_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "JudgingRound"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Score" ADD CONSTRAINT "Score_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Score" ADD CONSTRAINT "Score_judgeId_fkey" FOREIGN KEY ("judgeId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
