-- Additive migration for SCRUM-142: persistent verification attempt & decision history.
-- Intentionally additive only; preserves all existing User and VerificationRequest records.

CREATE TABLE IF NOT EXISTS "VerificationAttempt" (
    "id" TEXT NOT NULL,
    "verificationRequestId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "status" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "nicFormat" TEXT,
    "dobMatch" BOOLEAN,
    "rejectionReason" TEXT,
    "checklistResult" TEXT,
    "reviewerId" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VerificationAttempt_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "VerificationAttempt_verificationRequestId_attemptNumber_key"
ON "VerificationAttempt"("verificationRequestId", "attemptNumber");

CREATE INDEX IF NOT EXISTS "VerificationAttempt_userId_attemptNumber_idx"
ON "VerificationAttempt"("userId", "attemptNumber");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'VerificationAttempt_verificationRequestId_fkey'
    ) THEN
        ALTER TABLE "VerificationAttempt"
        ADD CONSTRAINT "VerificationAttempt_verificationRequestId_fkey"
        FOREIGN KEY ("verificationRequestId") REFERENCES "VerificationRequest"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'VerificationAttempt_userId_fkey'
    ) THEN
        ALTER TABLE "VerificationAttempt"
        ADD CONSTRAINT "VerificationAttempt_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'VerificationAttempt_reviewerId_fkey'
    ) THEN
        ALTER TABLE "VerificationAttempt"
        ADD CONSTRAINT "VerificationAttempt_reviewerId_fkey"
        FOREIGN KEY ("reviewerId") REFERENCES "User"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
