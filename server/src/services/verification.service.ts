import { VerificationStatus } from "@prisma/client";
import { decryptData } from "./crypto.service";
import { maskNic } from "./nic.service";

export interface VerificationAttemptRecord {
  id: string;
  verificationRequestId: string;
  userId: string;
  attemptNumber: number;
  status: VerificationStatus;
  nicFormat: string | null;
  dobMatch: boolean | null;
  rejectionReason: string | null;
  checklistResult: string | null;
  reviewerId?: string | null;
  reviewer?: { id: string; fullName: string } | null;
  submittedAt: Date;
  reviewedAt: Date | null;
}

export interface SerializedVerificationAttempt {
  id: string;
  verificationRequestId: string;
  attemptNumber: number;
  status: VerificationStatus;
  nicFormat: string | null;
  dobMatch: boolean | null;
  rejectionReason: string | null;
  checklistResult: unknown;
  submittedAt: Date;
  reviewedAt: Date | null;
  reviewerId?: string | null;
  reviewerName?: string | null;
}

function parseChecklist(rawChecklist: string | null): unknown {
  if (!rawChecklist) {
    return null;
  }
  try {
    return JSON.parse(rawChecklist);
  } catch {
    return null;
  }
}

/**
 * Serialize a verification attempt without exposing encrypted/plaintext NICs or private document keys.
 */
export function serializeVerificationAttempt(
  attempt: VerificationAttemptRecord,
  options: { includeReviewerDetails?: boolean } = {}
): SerializedVerificationAttempt {
  const base: SerializedVerificationAttempt = {
    id: attempt.id,
    verificationRequestId: attempt.verificationRequestId,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    nicFormat: attempt.nicFormat,
    dobMatch: attempt.dobMatch,
    rejectionReason: attempt.rejectionReason,
    checklistResult: parseChecklist(attempt.checklistResult),
    submittedAt: attempt.submittedAt,
    reviewedAt: attempt.reviewedAt
  };

  if (options.includeReviewerDetails) {
    base.reviewerId = attempt.reviewerId ?? null;
    base.reviewerName = attempt.reviewer?.fullName ?? null;
  }

  return base;
}

export interface VerificationQueueSourceItem {
  id: string;
  userId: string;
  encryptedNic: string | null;
  nicFormat: string | null;
  dobMatch: boolean | null;
  gramaNiladhariDocUrl: string | null;
  businessRegDocUrl: string | null;
  institutionDocUrl: string | null;
  status: VerificationStatus;
  rejectionReason: string | null;
  checklistResult: string | null;
  createdAt: Date;
  updatedAt: Date;
  reviewedAt: Date | null;
  user: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
    dateOfBirth: Date;
    district: { nameEn: string } | null;
    roles: Array<{ role: string }>;
    employerProfile: {
      companyName: string;
      businessRegNumber: string | null;
    } | null;
  };
  attempts?: VerificationAttemptRecord[];
}

/**
 * Serialize a verification queue item according to strict role privacy capabilities.
 * Only Verifiers receive `rawNic` and private document access URLs; Admins receive masked NIC and status metadata only.
 */
export function serializeVerificationQueueItem(
  item: VerificationQueueSourceItem,
  options: { canViewUnmaskedNic: boolean; canViewDocuments: boolean }
) {
  let decryptedNic: string | null = null;
  if (item.encryptedNic) {
    try {
      decryptedNic = decryptData(item.encryptedNic);
    } catch {
      throw new Error("Verification queue contains unreadable encrypted data");
    }
  }

  const base: Record<string, unknown> = {
    id: item.id,
    userId: item.userId,
    fullName: item.user.fullName,
    email: item.user.email,
    phone: item.user.phone,
    dateOfBirth: item.user.dateOfBirth,
    district: item.user.district?.nameEn || "N/A",
    roles: item.user.roles.map((r) => r.role),
    employerCompany: item.user.employerProfile?.companyName,
    businessRegNumber: item.user.employerProfile?.businessRegNumber,
    maskedNic: decryptedNic ? maskNic(decryptedNic) : null,
    nicFormat: item.nicFormat,
    dobMatch: item.dobMatch,
    hasGramaNiladhariDoc: Boolean(item.gramaNiladhariDocUrl),
    hasBusinessRegDoc: Boolean(item.businessRegDocUrl),
    hasInstitutionDoc: Boolean(item.institutionDocUrl),
    status: item.status,
    rejectionReason: item.rejectionReason,
    checklistResult: parseChecklist(item.checklistResult),
    submittedAt: item.updatedAt,
    createdAt: item.createdAt,
    reviewedAt: item.reviewedAt,
    attempts: (item.attempts || []).map((attempt) =>
      serializeVerificationAttempt(attempt, { includeReviewerDetails: true })
    )
  };

  if (options.canViewUnmaskedNic) {
    base.rawNic = decryptedNic;
  }

  if (options.canViewDocuments) {
    base.gramaNiladhariDocUrl = item.gramaNiladhariDocUrl
      ? `/api/verification/document/${item.id}/gramaNiladhariDoc`
      : null;
    base.businessRegDocUrl = item.businessRegDocUrl
      ? `/api/verification/document/${item.id}/businessRegDoc`
      : null;
    base.institutionDocUrl = item.institutionDocUrl
      ? `/api/verification/document/${item.id}/institutionDoc`
      : null;
  }

  return base;
}

export function serializeMyVerificationStatus(record: {
  id: string;
  status: VerificationStatus;
  nicFormat: string | null;
  dobMatch: boolean | null;
  rejectionReason: string | null;
  gramaNiladhariDocUrl: string | null;
  businessRegDocUrl: string | null;
  institutionDocUrl: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: record.id,
    status: record.status,
    nicFormat: record.nicFormat,
    dobMatch: record.dobMatch,
    rejectionReason: record.rejectionReason,
    hasGramaNiladhariDoc: Boolean(record.gramaNiladhariDocUrl),
    hasBusinessRegDoc: Boolean(record.businessRegDocUrl),
    hasInstitutionDoc: Boolean(record.institutionDocUrl),
    submittedAt: record.updatedAt,
    reviewedAt: record.reviewedAt,
    createdAt: record.createdAt
  };
}
