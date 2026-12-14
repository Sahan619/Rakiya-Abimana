import { Router, Request, Response, RequestHandler } from "express";
import { PrismaClient, VerificationStatus, Role } from "@prisma/client";
import {
  authenticateToken,
  isAuthorizedUnmaskedNicReviewer,
  isAuthorizedVerificationDocumentReviewer
} from "../middleware/auth.middleware";
import { requirePermission } from "../middleware/role.middleware";
import { uploadVerificationDocs } from "../middleware/upload.middleware";
import { encryptData } from "../services/crypto.service";
import { getVerificationHook } from "../services/nic.service";
import { logAuditAction } from "../services/audit.service";
import { createNotification } from "../services/notification.service";
import { hasPermission } from "../config/permissions";
import {
  createPresignedGetUrl,
  deleteFromS3,
  uploadToS3,
  validateUpload
} from "../services/s3-upload.service";
import {
  serializeMyVerificationStatus,
  serializeVerificationAttempt,
  serializeVerificationQueueItem
} from "../services/verification.service";

export interface VerificationRouterDeps {
  prisma?: PrismaClient;
  authenticate?: RequestHandler;
  uploadFields?: RequestHandler;
  s3?: {
    validateUpload: typeof validateUpload;
    uploadToS3: typeof uploadToS3;
    deleteFromS3: typeof deleteFromS3;
    createPresignedGetUrl: typeof createPresignedGetUrl;
  };
  auditLogger?: typeof logAuditAction;
  notifier?: typeof createNotification;
}

class VerificationHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const VALID_VERIFICATION_STATUSES = new Set<string>(Object.values(VerificationStatus));

export function createVerificationRouter(deps: VerificationRouterDeps = {}) {
  const router = Router();
  const prisma = deps.prisma ?? new PrismaClient();
  const auth = deps.authenticate ?? authenticateToken;
  const uploadFields =
    deps.uploadFields ??
    uploadVerificationDocs.fields([
      { name: "gramaNiladhariDoc", maxCount: 1 },
      { name: "businessRegDoc", maxCount: 1 },
      { name: "institutionDoc", maxCount: 1 }
    ]);
  const s3 = deps.s3 ?? {
    validateUpload,
    uploadToS3,
    deleteFromS3,
    createPresignedGetUrl
  };
  const auditLogger = deps.auditLogger ?? logAuditAction;
  const notifier = deps.notifier ?? createNotification;

  // POST /api/verification/submit - User submits or resubmits identity / business verification
  router.post(
    "/submit",
    auth,
    requirePermission("verification:submit"),
    uploadFields,
    async (req: Request, res: Response) => {
      const uploadedKeys: string[] = [];
      let uploadedFilesPersisted = false;
      try {
        const { nicNumber } = req.body;
        const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;

        const user = await prisma.user.findUnique({
          where: { id: req.user!.id },
          include: { roles: true, funderProfile: true }
        });

        if (!user) {
          return res.status(404).json({ error: "User not found" });
        }

        const existingReq = await prisma.verificationRequest.findUnique({
          where: { userId: user.id }
        });

        if (existingReq?.status === VerificationStatus.APPROVED) {
          return res.status(400).json({ error: "Your verification is already approved." });
        }

        const roles = user.roles.map((item) => item.role);

        const hasNic = typeof nicNumber === "string" && nicNumber.trim().length > 0;
        const hasPersistedNic = Boolean(existingReq?.encryptedNic);
        const hasDocument = Boolean(
          files?.gramaNiladhariDoc?.[0] || files?.businessRegDoc?.[0] || files?.institutionDoc?.[0]
        );
        const hasPersistedDocument = Boolean(
          existingReq?.gramaNiladhariDocUrl ||
            existingReq?.businessRegDocUrl ||
            existingReq?.institutionDocUrl
        );

        if (roles.includes(Role.Employer) || roles.includes(Role.Entrepreneur)) {
          if (!hasNic && !hasPersistedNic) {
            return res.status(400).json({
              error: "NIC is required for Employer and Entrepreneur identity verification."
            });
          }
        } else if (
          roles.includes(Role.Funder) &&
          user.funderProfile?.accountType === "INDIVIDUAL" &&
          !hasNic &&
          !hasPersistedNic
        ) {
          return res.status(400).json({
            error: "NIC is required for individual Funder identity verification."
          });
        } else if (
          roles.includes(Role.TrainingProvider) &&
          !hasDocument &&
          !hasNic &&
          !hasPersistedDocument &&
          !hasPersistedNic
        ) {
          return res.status(400).json({
            error: "Please provide an institution document or representative identity document."
          });
        } else if (
          roles.includes(Role.JobSeeker) &&
          !hasNic &&
          !hasDocument &&
          !hasPersistedNic &&
          !hasPersistedDocument
        ) {
          return res.status(400).json({
            error: "Verification is optional, but provide a document or NIC when submitting a request."
          });
        }

        // 1. Run Verification Hook Interface (Format check & DOB extraction)
        let hookResult: Awaited<ReturnType<ReturnType<typeof getVerificationHook>["verify"]>> | null = null;
        if (hasNic) {
          const hook = getVerificationHook();
          hookResult = await hook.verify(nicNumber.trim(), user.dateOfBirth);

          if (!hookResult.isFormatValid) {
            return res.status(400).json({
              error: "Invalid Sri Lankan NIC number format.",
              details: hookResult.details
            });
          }
        }

        // 2. Encrypt NIC at rest using AES-256-GCM
        const encryptedNic = hasNic
          ? encryptData(nicNumber.trim().toUpperCase())
          : existingReq?.encryptedNic || null;

        // 3. Upload new documents to private S3 storage
        let gramaDocUrl: string | undefined;
        let businessDocUrl: string | undefined;
        let institutionDocUrl: string | undefined;
        const uploadedMetadata: Array<{
          key: string;
          originalName: string;
          mimeType: string;
          size: number;
        }> = [];
        const documentFields = [
          ["gramaNiladhariDoc", "grama"],
          ["businessRegDoc", "business"],
          ["institutionDoc", "institution"]
        ] as const;

        for (const [fieldName, outputName] of documentFields) {
          const file = files?.[fieldName]?.[0];
          if (!file) continue;

          try {
            s3.validateUpload(file);
          } catch (validationError: any) {
            await Promise.allSettled(uploadedKeys.map((key) => s3.deleteFromS3(key)));
            return res.status(400).json({
              error: validationError?.message || "Invalid verification document"
            });
          }

          const uploaded = await s3.uploadToS3(file, "verification", user.id);
          uploadedKeys.push(uploaded.key);
          uploadedMetadata.push(uploaded);
          if (outputName === "grama") gramaDocUrl = uploaded.key;
          if (outputName === "business") businessDocUrl = uploaded.key;
          if (outputName === "institution") institutionDocUrl = uploaded.key;
        }

        const checklistJson = JSON.stringify({
          formatCheckPassed: hookResult?.isFormatValid ?? (existingReq?.nicFormat ? true : null),
          dobMatchCalculated: hookResult?.dobMatch ?? existingReq?.dobMatch ?? null,
          hookUsed: hookResult?.hookName || "DocumentReviewOnly",
          hookDetails:
            hookResult?.details ||
            (existingReq?.nicFormat
              ? "Previous validated NIC retained with updated documents."
              : "No NIC submitted; documents require manual review.")
        });

        const submissionTimestamp = new Date();
        const verificationData = {
          encryptedNic,
          nicFormat: hookResult?.format || existingReq?.nicFormat || null,
          dobMatch: hookResult?.dobMatch ?? existingReq?.dobMatch ?? null, // Uneditable system-set value
          gramaNiladhariDocUrl: gramaDocUrl || existingReq?.gramaNiladhariDocUrl || null,
          businessRegDocUrl: businessDocUrl || existingReq?.businessRegDocUrl || null,
          institutionDocUrl: institutionDocUrl || existingReq?.institutionDocUrl || null,
          status: VerificationStatus.PENDING,
          rejectionReason: null,
          reviewerId: null,
          reviewedAt: null,
          checklistResult: checklistJson
        };

        const { savedRequest, attemptNumber } = await prisma.$transaction(async (transaction) => {
          const currentReq = await transaction.verificationRequest.findUnique({
            where: { userId: user.id },
            include: {
              attempts: {
                orderBy: { attemptNumber: "desc" },
                take: 1
              }
            }
          });

          if (currentReq?.status === VerificationStatus.APPROVED) {
            throw new VerificationHttpError(400, "Your verification is already approved.");
          }

          const saved = await transaction.verificationRequest.upsert({
            where: { userId: user.id },
            update: verificationData,
            create: {
              ...verificationData,
              userId: user.id
            }
          });

          const latestAttempt = currentReq?.attempts?.[0];
          let currentAttemptNumber: number;

          if (latestAttempt && latestAttempt.status === VerificationStatus.PENDING) {
            // Update the active unreviewed PENDING attempt rather than creating duplicate pending history rows
            await transaction.verificationAttempt.update({
              where: { id: latestAttempt.id },
              data: {
                nicFormat: saved.nicFormat,
                dobMatch: saved.dobMatch,
                checklistResult: checklistJson,
                submittedAt: submissionTimestamp
              }
            });
            currentAttemptNumber = latestAttempt.attemptNumber;
          } else {
            currentAttemptNumber = (latestAttempt?.attemptNumber ?? 0) + 1;
            await transaction.verificationAttempt.create({
              data: {
                verificationRequestId: saved.id,
                userId: user.id,
                attemptNumber: currentAttemptNumber,
                status: VerificationStatus.PENDING,
                nicFormat: saved.nicFormat,
                dobMatch: saved.dobMatch,
                checklistResult: checklistJson,
                submittedAt: submissionTimestamp
              }
            });
          }

          if (uploadedMetadata.length > 0) {
            await transaction.uploadedFile.createMany({
              data: uploadedMetadata.map((file) => ({
                key: file.key,
                originalName: file.originalName,
                mimeType: file.mimeType,
                size: file.size,
                category: "verification",
                entityType: "VerificationRequest",
                entityId: saved.id,
                uploaderId: user.id
              }))
            });
          }

          return { savedRequest: saved, attemptNumber: currentAttemptNumber };
        });
        uploadedFilesPersisted = uploadedMetadata.length > 0;

        if (uploadedMetadata.length > 0) {
          const replacedKeys = [
            gramaDocUrl && existingReq?.gramaNiladhariDocUrl !== gramaDocUrl
              ? existingReq?.gramaNiladhariDocUrl
              : null,
            businessDocUrl && existingReq?.businessRegDocUrl !== businessDocUrl
              ? existingReq?.businessRegDocUrl
              : null,
            institutionDocUrl && existingReq?.institutionDocUrl !== institutionDocUrl
              ? existingReq?.institutionDocUrl
              : null
          ].filter((key): key is string => key != null && !key.startsWith("/uploads/"));

          if (replacedKeys.length > 0) {
            await prisma.uploadedFile.deleteMany({
              where: { key: { in: replacedKeys } }
            });
            await Promise.allSettled(replacedKeys.map((key) => s3.deleteFromS3(key)));
          }
        }

        await auditLogger(prisma, {
          action: "VERIFICATION_SUBMITTED",
          actorId: user.id,
          targetType: "VerificationRequest",
          targetId: savedRequest.id,
          details: {
            attemptNumber,
            nicFormat: savedRequest.nicFormat,
            dobMatch: savedRequest.dobMatch
          }
        });

        return res.status(201).json({
          message: "Verification documents submitted successfully and are pending review.",
          status: savedRequest.status,
          dobMatch: savedRequest.dobMatch,
          nicFormat: savedRequest.nicFormat,
          attemptNumber
        });
      } catch (err: any) {
        if (err instanceof VerificationHttpError) {
          if (!uploadedFilesPersisted) {
            await Promise.allSettled(uploadedKeys.map((key) => s3.deleteFromS3(key)));
          }
          return res.status(err.status).json({ error: err.message });
        }
        if (err?.code === "P2002") {
          if (!uploadedFilesPersisted) {
            await Promise.allSettled(uploadedKeys.map((key) => s3.deleteFromS3(key)));
          }
          return res.status(409).json({
            error: "A concurrent verification submission is already in progress. Please refresh and try again."
          });
        }
        console.error("Verification submit error:", err);
        if (!uploadedFilesPersisted) {
          await Promise.allSettled(uploadedKeys.map((key) => s3.deleteFromS3(key)));
        }
        return res.status(500).json({ error: "Failed to submit verification details" });
      }
    }
  );

  // GET /api/verification/document/:id/:field - Private, short-lived document access (Verifier or Document Owner ONLY)
  router.get(
    "/document/:id/:field",
    auth,
    async (req: Request, res: Response) => {
      try {
        const fields: Record<string, "gramaNiladhariDocUrl" | "businessRegDocUrl" | "institutionDocUrl"> = {
          gramaNiladhariDoc: "gramaNiladhariDocUrl",
          businessRegDoc: "businessRegDocUrl",
          institutionDoc: "institutionDocUrl"
        };
        const field = fields[req.params.field];
        if (!field) {
          return res.status(400).json({ error: "Invalid document field" });
        }

        const isVerifier = isAuthorizedVerificationDocumentReviewer(req.user!.roles);
        const canOwnVerification = hasPermission(req.user!.roles, "verification:submit");
        if (!isVerifier && !canOwnVerification) {
          return res.status(403).json({ error: "Access denied. Insufficient permissions." });
        }

        const verification = await prisma.verificationRequest.findUnique({
          where: { id: req.params.id },
          select: {
            userId: true,
            gramaNiladhariDocUrl: true,
            businessRegDocUrl: true,
            institutionDocUrl: true
          }
        });
        if (!verification) {
          return res.status(404).json({ error: "Verification request not found" });
        }

        if (verification.userId !== req.user!.id && !isVerifier) {
          return res.status(403).json({ error: "Access denied. Insufficient permissions." });
        }

        const key = verification[field];
        if (!key) {
          return res.status(404).json({ error: "Document not found" });
        }

        res.setHeader("Cache-Control", "no-store, private");
        if (key.startsWith("/uploads/")) {
          return res.redirect(key);
        }
        return res.redirect(await s3.createPresignedGetUrl(key, 300));
      } catch (err) {
        console.error("Verification document access error:", err);
        return res.status(500).json({ error: "Failed to access verification document" });
      }
    }
  );

  // GET /api/verification/my-status - User checks own verification status and decision history
  router.get("/my-status", auth, async (req: Request, res: Response) => {
    try {
      const record = await prisma.verificationRequest.findUnique({
        where: { userId: req.user!.id },
        select: {
          id: true,
          status: true,
          nicFormat: true,
          dobMatch: true,
          rejectionReason: true,
          gramaNiladhariDocUrl: true,
          businessRegDocUrl: true,
          institutionDocUrl: true,
          reviewedAt: true,
          createdAt: true,
          updatedAt: true,
          attempts: {
            orderBy: { attemptNumber: "desc" }
          }
        }
      });

      res.setHeader("Cache-Control", "no-store, private");
      return res.json({
        verification: record ? serializeMyVerificationStatus(record) : null,
        isVerified: req.user!.isVerified,
        history: (record?.attempts || []).map((attempt) =>
          serializeVerificationAttempt(attempt, { includeReviewerDetails: false })
        )
      });
    } catch (err) {
      return res.status(500).json({ error: "Failed to fetch verification status" });
    }
  });

  // GET /api/verification/history - Authenticated user's own verification decision history
  router.get("/history", auth, async (req: Request, res: Response) => {
    try {
      const attempts = await prisma.verificationAttempt.findMany({
        where: { userId: req.user!.id },
        orderBy: { attemptNumber: "desc" }
      });

      res.setHeader("Cache-Control", "no-store, private");
      return res.json({
        history: attempts.map((attempt) =>
          serializeVerificationAttempt(attempt, { includeReviewerDetails: false })
        )
      });
    } catch (err) {
      return res.status(500).json({ error: "Failed to fetch verification history" });
    }
  });

  // GET /api/verification/queue - Verifiers (full NIC & doc links) or Admins (masked NIC & statuses only)
  router.get(
    "/queue",
    auth,
    requirePermission("verification:review"),
    async (req: Request, res: Response) => {
      try {
        const statusParam = String(req.query.status || "PENDING");
        if (!VALID_VERIFICATION_STATUSES.has(statusParam)) {
          return res.status(400).json({ error: "Invalid verification status filter" });
        }

        const requests = await prisma.verificationRequest.findMany({
          where: {
            status: statusParam as VerificationStatus
          },
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                email: true,
                phone: true,
                dateOfBirth: true,
                district: true,
                roles: { select: { role: true } },
                employerProfile: true
              }
            },
            attempts: {
              include: {
                reviewer: {
                  select: { id: true, fullName: true }
                }
              },
              orderBy: { attemptNumber: "desc" }
            }
          },
          orderBy: { createdAt: "asc" }
        });

        const canViewUnmaskedNic = isAuthorizedUnmaskedNicReviewer(req.user!.roles);
        const canViewDocuments = isAuthorizedVerificationDocumentReviewer(req.user!.roles);

        const enriched = requests.map((item) =>
          serializeVerificationQueueItem(item as any, {
            canViewUnmaskedNic,
            canViewDocuments
          })
        );

        res.setHeader("Cache-Control", "no-store, private");
        return res.json({ queue: enriched });
      } catch (err) {
        console.error("Queue fetch error:", err);
        return res.status(500).json({ error: "Failed to fetch verification queue" });
      }
    }
  );

  // GET /api/verification/:id/history - Verification decision history for owner or authorized reviewer
  router.get("/:id/history", auth, async (req: Request, res: Response) => {
    try {
      const canReview = hasPermission(req.user!.roles, "verification:review");
      const canOwn = hasPermission(req.user!.roles, "verification:submit");
      if (!canReview && !canOwn) {
        return res.status(403).json({ error: "Access denied. Insufficient permissions." });
      }

      const verification = await prisma.verificationRequest.findUnique({
        where: { id: req.params.id },
        select: {
          id: true,
          userId: true,
          status: true,
          attempts: {
            include: {
              reviewer: {
                select: { id: true, fullName: true }
              }
            },
            orderBy: { attemptNumber: "desc" }
          }
        }
      });

      if (!verification) {
        return res.status(404).json({ error: "Verification request not found" });
      }

      if (verification.userId !== req.user!.id && !canReview) {
        return res.status(403).json({ error: "Access denied. Insufficient permissions." });
      }

      res.setHeader("Cache-Control", "no-store, private");
      return res.json({
        verificationId: verification.id,
        status: verification.status,
        history: verification.attempts.map((attempt) =>
          serializeVerificationAttempt(attempt, { includeReviewerDetails: canReview })
        )
      });
    } catch (err) {
      return res.status(500).json({ error: "Failed to fetch verification history" });
    }
  });

  // POST /api/verification/:id/review - Verifier approves or rejects pending verification request
  router.post(
    "/:id/review",
    auth,
    requirePermission("verification:review"),
    async (req: Request, res: Response) => {
      try {
        const { id } = req.params;
        const { decision, rejectionReason, checklist } = req.body;

        if (!decision || (decision !== "APPROVE" && decision !== "REJECT")) {
          return res.status(400).json({ error: "Decision must be either 'APPROVE' or 'REJECT'." });
        }

        const trimmedReason = typeof rejectionReason === "string" ? rejectionReason.trim() : "";
        if (decision === "REJECT" && !trimmedReason) {
          return res.status(400).json({
            error: "A rejection reason is mandatory when rejecting a verification."
          });
        }

        const isApproved = decision === "APPROVE";
        const newStatus = isApproved ? VerificationStatus.APPROVED : VerificationStatus.REJECTED;
        const decisionTime = new Date();
        const checklistJson = checklist ? JSON.stringify(checklist) : undefined;

        const reviewResult = await prisma.$transaction(async (transaction) => {
          const existingReq = await transaction.verificationRequest.findUnique({
            where: { id },
            select: {
              id: true,
              userId: true,
              status: true,
              nicFormat: true,
              dobMatch: true,
              checklistResult: true,
              createdAt: true,
              updatedAt: true
            }
          });

          if (!existingReq) {
            throw new VerificationHttpError(404, "Verification request not found");
          }

          if (existingReq.status !== VerificationStatus.PENDING) {
            throw new VerificationHttpError(
              409,
              "This verification request has already been reviewed. Resubmission is required before another decision can be made."
            );
          }

          const claimed = await transaction.verificationRequest.updateMany({
            where: { id, status: VerificationStatus.PENDING },
            data: {
              status: newStatus,
              rejectionReason: isApproved ? null : trimmedReason,
              checklistResult: checklistJson,
              reviewerId: req.user!.id,
              reviewedAt: decisionTime
            }
          });

          if (claimed.count === 0) {
            throw new VerificationHttpError(
              409,
              "This verification request has already been reviewed. Resubmission is required before another decision can be made."
            );
          }

          const latestPendingAttempt = await transaction.verificationAttempt.findFirst({
            where: {
              verificationRequestId: id,
              status: VerificationStatus.PENDING
            },
            orderBy: { attemptNumber: "desc" }
          });

          let attemptNumber: number;
          if (latestPendingAttempt) {
            await transaction.verificationAttempt.update({
              where: { id: latestPendingAttempt.id },
              data: {
                status: newStatus,
                rejectionReason: isApproved ? null : trimmedReason,
                checklistResult: checklistJson ?? latestPendingAttempt.checklistResult,
                reviewerId: req.user!.id,
                reviewedAt: decisionTime
              }
            });
            attemptNumber = latestPendingAttempt.attemptNumber;
          } else {
            const lastAttempt = await transaction.verificationAttempt.findFirst({
              where: { verificationRequestId: id },
              orderBy: { attemptNumber: "desc" },
              select: { attemptNumber: true }
            });
            attemptNumber = (lastAttempt?.attemptNumber ?? 0) + 1;
            await transaction.verificationAttempt.create({
              data: {
                verificationRequestId: id,
                userId: existingReq.userId,
                attemptNumber,
                status: newStatus,
                nicFormat: existingReq.nicFormat,
                dobMatch: existingReq.dobMatch,
                rejectionReason: isApproved ? null : trimmedReason,
                checklistResult: checklistJson ?? existingReq.checklistResult,
                reviewerId: req.user!.id,
                submittedAt: existingReq.updatedAt || existingReq.createdAt,
                reviewedAt: decisionTime
              }
            });
          }

          await transaction.user.update({
            where: { id: existingReq.userId },
            data: {
              isVerified: isApproved
            }
          });

          return {
            userId: existingReq.userId,
            attemptNumber
          };
        });

        await auditLogger(prisma, {
          action: isApproved ? "VERIFICATION_APPROVED" : "VERIFICATION_REJECTED",
          actorId: req.user!.id,
          targetType: "VerificationRequest",
          targetId: id,
          details: {
            userId: reviewResult.userId,
            attemptNumber: reviewResult.attemptNumber,
            rejectionReason: isApproved ? undefined : trimmedReason,
            checklist
          }
        });

        await notifier(prisma, {
          userId: reviewResult.userId,
          type: "VERIFICATION",
          title: isApproved ? "Identity & Business Verified" : "Verification Request Declined",
          message: isApproved
            ? "Congratulations! Your identity and documents have been verified. You now have the Verified badge."
            : `Your verification request was not approved. Reason: ${trimmedReason}`,
          link: "/verification"
        });

        return res.json({
          message: isApproved ? "User verification approved successfully" : "User verification rejected",
          status: newStatus,
          attemptNumber: reviewResult.attemptNumber
        });
      } catch (err: any) {
        if (err instanceof VerificationHttpError) {
          return res.status(err.status).json({ error: err.message });
        }
        console.error("Review decision error:", err);
        return res.status(500).json({ error: "Failed to process verification decision" });
      }
    }
  );

  return router;
}

export default createVerificationRouter();
