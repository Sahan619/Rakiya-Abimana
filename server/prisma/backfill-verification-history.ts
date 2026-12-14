import { PrismaClient, VerificationStatus } from "@prisma/client";
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.resolve(__dirname, "../.env") });

const prisma = new PrismaClient();

function safeParseDetails(raw: string | null): Record<string, any> | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Safely and idempotently backfills VerificationAttempt rows from existing
 * VerificationRequest records and recoverable VerificationRequest AuditLog entries
 * without modifying existing VerificationRequest data or inventing unrecorded reasons.
 */
async function backfillVerificationHistory() {
  const requests = await prisma.verificationRequest.findMany({
    include: {
      attempts: {
        orderBy: { attemptNumber: "asc" }
      }
    },
    orderBy: { createdAt: "asc" }
  });

  let createdCount = 0;

  for (const request of requests) {
    if (request.attempts.length > 0) {
      continue;
    }

    const auditLogs = await prisma.auditLog.findMany({
      where: {
        targetType: "VerificationRequest",
        targetId: request.id,
        action: {
          in: ["VERIFICATION_SUBMITTED", "VERIFICATION_REJECTED", "VERIFICATION_APPROVED"]
        }
      },
      orderBy: { createdAt: "asc" }
    });

    const attemptsToCreate: Array<{
      verificationRequestId: string;
      userId: string;
      attemptNumber: number;
      status: VerificationStatus;
      nicFormat: string | null;
      dobMatch: boolean | null;
      rejectionReason: string | null;
      checklistResult: string | null;
      reviewerId: string | null;
      submittedAt: Date;
      reviewedAt: Date | null;
    }> = [];

    if (auditLogs.length > 0) {
      let currentAttempt: (typeof attemptsToCreate)[number] | null = null;
      let nextAttemptNumber = 1;

      for (const log of auditLogs) {
        const details = safeParseDetails(log.details);

        if (log.action === "VERIFICATION_SUBMITTED") {
          if (currentAttempt) {
            currentAttempt.nicFormat = details?.nicFormat ?? currentAttempt.nicFormat;
            currentAttempt.dobMatch =
              typeof details?.dobMatch === "boolean" ? details.dobMatch : currentAttempt.dobMatch;
            currentAttempt.submittedAt = log.createdAt;
          } else {
            currentAttempt = {
              verificationRequestId: request.id,
              userId: request.userId,
              attemptNumber: nextAttemptNumber++,
              status: VerificationStatus.PENDING,
              nicFormat: details?.nicFormat ?? request.nicFormat,
              dobMatch: typeof details?.dobMatch === "boolean" ? details.dobMatch : request.dobMatch,
              rejectionReason: null,
              checklistResult: null,
              reviewerId: null,
              submittedAt: log.createdAt,
              reviewedAt: null
            };
          }
        } else if (log.action === "VERIFICATION_REJECTED" || log.action === "VERIFICATION_APPROVED") {
          const isApproved = log.action === "VERIFICATION_APPROVED";
          if (!currentAttempt) {
            currentAttempt = {
              verificationRequestId: request.id,
              userId: request.userId,
              attemptNumber: nextAttemptNumber++,
              status: VerificationStatus.PENDING,
              nicFormat: request.nicFormat,
              dobMatch: request.dobMatch,
              rejectionReason: null,
              checklistResult: null,
              reviewerId: null,
              submittedAt: request.createdAt,
              reviewedAt: null
            };
          }
          currentAttempt.status = isApproved
            ? VerificationStatus.APPROVED
            : VerificationStatus.REJECTED;
          currentAttempt.rejectionReason = isApproved
            ? null
            : typeof details?.rejectionReason === "string"
              ? details.rejectionReason
              : null;
          currentAttempt.checklistResult = details?.checklist
            ? JSON.stringify(details.checklist)
            : null;
          currentAttempt.reviewerId = log.actorId || request.reviewerId;
          currentAttempt.reviewedAt = log.createdAt;

          attemptsToCreate.push(currentAttempt);
          currentAttempt = null;
        }
      }

      if (currentAttempt) {
        currentAttempt.status = request.status;
        currentAttempt.nicFormat = request.nicFormat;
        currentAttempt.dobMatch = request.dobMatch;
        currentAttempt.rejectionReason = request.rejectionReason;
        currentAttempt.checklistResult = request.checklistResult;
        if (request.status !== VerificationStatus.PENDING) {
          currentAttempt.reviewerId = request.reviewerId;
          currentAttempt.reviewedAt = request.reviewedAt;
        }
        attemptsToCreate.push(currentAttempt);
      }
    }

    if (attemptsToCreate.length === 0) {
      attemptsToCreate.push({
        verificationRequestId: request.id,
        userId: request.userId,
        attemptNumber: 1,
        status: request.status,
        nicFormat: request.nicFormat,
        dobMatch: request.dobMatch,
        rejectionReason: request.rejectionReason,
        checklistResult: request.checklistResult,
        reviewerId: request.status === VerificationStatus.PENDING ? null : request.reviewerId,
        submittedAt: request.createdAt,
        reviewedAt: request.status === VerificationStatus.PENDING ? null : request.reviewedAt
      });
    }

    await prisma.verificationAttempt.createMany({
      data: attemptsToCreate,
      skipDuplicates: true
    });
    createdCount += attemptsToCreate.length;
  }

  console.log(`Backfilled ${createdCount} verification attempt record(s) across ${requests.length} verification request(s).`);
}

backfillVerificationHistory()
  .catch((error) => {
    console.error("Verification history backfill failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
