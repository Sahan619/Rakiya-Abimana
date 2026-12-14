import assert from "node:assert/strict";
import crypto from "node:crypto";
import express, { NextFunction, Request, Response } from "express";
import { AddressInfo } from "node:net";
import { Readable } from "node:stream";
import { after, test } from "node:test";
import { PrismaClient, Role, VerificationStatus } from "@prisma/client";
import { validateUpload } from "../services/s3-upload.service";
import { encryptData } from "../services/crypto.service";
import { AuthenticatedUser, isAuthorizedVerificationDocumentReviewer } from "../middleware/auth.middleware";

const originalKey = process.env.ENCRYPTION_KEY;
process.env.ENCRYPTION_KEY = "1111111111111111111111111111111111111111111111111111111111111111";
process.env.AWS_REGION = process.env.AWS_REGION || "ap-southeast-2";
process.env.AWS_S3_BUCKET_NAME = process.env.AWS_S3_BUCKET_NAME || "rakiya-abimana-test-bucket";

const { createVerificationRouter } = require("./verification.routes") as typeof import("./verification.routes");
const { createUploadRouter } = require("./upload.routes") as typeof import("./upload.routes");

interface MockUser {
  id: string;
  email: string;
  fullName: string;
  dateOfBirth: Date;
  phone: string | null;
  isVerified: boolean;
  preferredLanguage: string;
  roles: Role[];
  district: { nameEn: string } | null;
  employerProfile: { companyName: string; businessRegNumber: string | null } | null;
  funderProfile: { accountType: string } | null;
}

interface MockVerificationRequest {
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
  reviewerId: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface MockVerificationAttempt {
  id: string;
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
  createdAt: Date;
  updatedAt: Date;
}

interface MockUploadedFile {
  id: string;
  key: string;
  originalName: string;
  mimeType: string;
  size: number;
  category: string;
  entityType: string | null;
  entityId: string | null;
  uploaderId: string;
  createdAt: Date;
}

function createTestHarness() {
  const users = new Map<string, MockUser>();
  const verificationRequests = new Map<string, MockVerificationRequest>();
  const verificationAttempts: MockVerificationAttempt[] = [];
  const uploadedFiles = new Map<string, MockUploadedFile>();
  const s3Objects = new Map<string, Buffer>();
  const auditEvents: Array<Record<string, unknown>> = [];
  const notifications: Array<Record<string, unknown>> = [];

  const addUser = (u: MockUser) => {
    users.set(u.id, u);
  };

  addUser({
    id: "admin-1",
    email: "admin@test.local",
    fullName: "Test Admin",
    dateOfBirth: new Date("1980-01-01T00:00:00.000Z"),
    phone: "+94770000001",
    isVerified: true,
    preferredLanguage: "en",
    roles: [Role.Admin],
    district: { nameEn: "Colombo" },
    employerProfile: null,
    funderProfile: null
  });
  addUser({
    id: "verifier-1",
    email: "verifier@test.local",
    fullName: "Test Verifier",
    dateOfBirth: new Date("1985-02-02T00:00:00.000Z"),
    phone: "+94770000002",
    isVerified: true,
    preferredLanguage: "en",
    roles: [Role.Verifier],
    district: { nameEn: "Colombo" },
    employerProfile: null,
    funderProfile: null
  });
  addUser({
    id: "employer-1",
    email: "employer1@test.local",
    fullName: "Test Employer One",
    dateOfBirth: new Date("1999-05-03T00:00:00.000Z"),
    phone: "+94770000003",
    isVerified: false,
    preferredLanguage: "en",
    roles: [Role.Employer],
    district: { nameEn: "Gampaha" },
    employerProfile: { companyName: "Test Co", businessRegNumber: "PV-TEST-1" },
    funderProfile: null
  });
  addUser({
    id: "entrepreneur-1",
    email: "entrepreneur1@test.local",
    fullName: "Test Entrepreneur One",
    dateOfBirth: new Date("1999-05-03T00:00:00.000Z"),
    phone: "+94770000004",
    isVerified: false,
    preferredLanguage: "en",
    roles: [Role.Entrepreneur],
    district: { nameEn: "Kandy" },
    employerProfile: null,
    funderProfile: null
  });
  addUser({
    id: "jobseeker-1",
    email: "jobseeker1@test.local",
    fullName: "Test JobSeeker One",
    dateOfBirth: new Date("1995-03-15T00:00:00.000Z"),
    phone: "+94770000005",
    isVerified: false,
    preferredLanguage: "en",
    roles: [Role.JobSeeker],
    district: { nameEn: "Colombo" },
    employerProfile: null,
    funderProfile: null
  });
  addUser({
    id: "funder-1",
    email: "funder1@test.local",
    fullName: "Test Funder One",
    dateOfBirth: new Date("1982-06-10T00:00:00.000Z"),
    phone: "+94770000006",
    isVerified: true,
    preferredLanguage: "en",
    roles: [Role.Funder],
    district: { nameEn: "Galle" },
    employerProfile: null,
    funderProfile: { accountType: "ORGANIZATION" }
  });

  // Pre-seed employer-1 verification request with fictional NIC and document for RBAC tests
  const seededVrId = "vr-employer-1";
  const seededS3Key = "verification/employer-1/dummy-gn-cert.pdf";
  const seededBrKey = "verification/employer-1/dummy-br-cert.pdf";
  s3Objects.set(seededS3Key, Buffer.from("%PDF-1.4\ndummy-gn\n%%EOF\n"));
  s3Objects.set(seededBrKey, Buffer.from("%PDF-1.4\ndummy-br\n%%EOF\n"));

  verificationRequests.set(seededVrId, {
    id: seededVrId,
    userId: "employer-1",
    encryptedNic: encryptData("991234567V"),
    nicFormat: "OLD",
    dobMatch: true,
    gramaNiladhariDocUrl: seededS3Key,
    businessRegDocUrl: seededBrKey,
    institutionDocUrl: null,
    status: VerificationStatus.PENDING,
    rejectionReason: null,
    checklistResult: JSON.stringify({ formatCheckPassed: true, dobMatchCalculated: true }),
    reviewerId: null,
    reviewedAt: null,
    createdAt: new Date("2026-12-01T10:00:00.000Z"),
    updatedAt: new Date("2026-12-01T10:00:00.000Z")
  });
  verificationAttempts.push({
    id: "attempt-employer-1-1",
    verificationRequestId: seededVrId,
    userId: "employer-1",
    attemptNumber: 1,
    status: VerificationStatus.PENDING,
    nicFormat: "OLD",
    dobMatch: true,
    rejectionReason: null,
    checklistResult: JSON.stringify({ formatCheckPassed: true, dobMatchCalculated: true }),
    reviewerId: null,
    submittedAt: new Date("2026-12-01T10:00:00.000Z"),
    reviewedAt: null,
    createdAt: new Date("2026-12-01T10:00:00.000Z"),
    updatedAt: new Date("2026-12-01T10:00:00.000Z")
  });
  uploadedFiles.set("file-employer-1", {
    id: "file-employer-1",
    key: seededS3Key,
    originalName: "dummy-gn-cert.pdf",
    mimeType: "application/pdf",
    size: 24,
    category: "verification",
    entityType: "VerificationRequest",
    entityId: seededVrId,
    uploaderId: "employer-1",
    createdAt: new Date("2026-12-01T10:00:00.000Z")
  });

  const findAttemptsForRequest = (vrId: string, order: "asc" | "desc" = "desc") => {
    const items = verificationAttempts
      .filter((a) => a.verificationRequestId === vrId)
      .map((a) => ({
        ...a,
        reviewer: a.reviewerId
          ? { id: a.reviewerId, fullName: users.get(a.reviewerId)?.fullName || "Reviewer" }
          : null
      }));
    items.sort((a, b) =>
      order === "desc" ? b.attemptNumber - a.attemptNumber : a.attemptNumber - b.attemptNumber
    );
    return items;
  };

  let txChain: Promise<unknown> = Promise.resolve();

  const prismaMock = {
    user: {
      findUnique: async ({ where }: any) => {
        const u = users.get(where.id);
        if (!u) return null;
        return {
          ...u,
          roles: u.roles.map((role) => ({ role }))
        };
      },
      update: async ({ where, data }: any) => {
        const u = users.get(where.id);
        if (!u) throw new Error("User not found");
        if (typeof data.isVerified === "boolean") {
          u.isVerified = data.isVerified;
        }
        return u;
      }
    },
    verificationRequest: {
      findUnique: async ({ where, include, select }: any) => {
        let vr: MockVerificationRequest | undefined;
        if (where.id) vr = verificationRequests.get(where.id);
        else if (where.userId) {
          vr = Array.from(verificationRequests.values()).find((item) => item.userId === where.userId);
        }
        if (!vr) return null;
        const result: any = { ...vr };
        const attemptsSpec = include?.attempts || select?.attempts;
        if (attemptsSpec) {
          const attempts = findAttemptsForRequest(vr.id, attemptsSpec.orderBy?.attemptNumber || "desc");
          result.attempts = attemptsSpec.take ? attempts.slice(0, attemptsSpec.take) : attempts;
        }
        return result;
      },
      findMany: async ({ where, include }: any) => {
        return Array.from(verificationRequests.values())
          .filter((item) => (!where?.status ? true : item.status === where.status))
          .map((item) => {
            const u = users.get(item.userId)!;
            return {
              ...item,
              user: include?.user
                ? {
                    id: u.id,
                    fullName: u.fullName,
                    email: u.email,
                    phone: u.phone,
                    dateOfBirth: u.dateOfBirth,
                    district: u.district,
                    roles: u.roles.map((role) => ({ role })),
                    employerProfile: u.employerProfile
                  }
                : undefined,
              attempts: include?.attempts ? findAttemptsForRequest(item.id, "desc") : undefined
            };
          });
      },
      upsert: async ({ where, update, create }: any) => {
        const existing = Array.from(verificationRequests.values()).find(
          (item) => item.userId === where.userId
        );
        const now = new Date();
        if (existing) {
          Object.assign(existing, update, { updatedAt: now });
          return { ...existing };
        }
        const created: MockVerificationRequest = {
          id: `vr-${crypto.randomUUID()}`,
          userId: create.userId,
          encryptedNic: create.encryptedNic ?? null,
          nicFormat: create.nicFormat ?? null,
          dobMatch: create.dobMatch ?? null,
          gramaNiladhariDocUrl: create.gramaNiladhariDocUrl ?? null,
          businessRegDocUrl: create.businessRegDocUrl ?? null,
          institutionDocUrl: create.institutionDocUrl ?? null,
          status: create.status ?? VerificationStatus.PENDING,
          rejectionReason: create.rejectionReason ?? null,
          checklistResult: create.checklistResult ?? null,
          reviewerId: create.reviewerId ?? null,
          reviewedAt: create.reviewedAt ?? null,
          createdAt: now,
          updatedAt: now
        };
        verificationRequests.set(created.id, created);
        return { ...created };
      },
      updateMany: async ({ where, data }: any) => {
        const target = verificationRequests.get(where.id);
        if (!target || (where.status && target.status !== where.status)) {
          return { count: 0 };
        }
        Object.assign(target, data, { updatedAt: new Date() });
        return { count: 1 };
      }
    },
    verificationAttempt: {
      findFirst: async ({ where, orderBy }: any) => {
        let items = verificationAttempts.filter(
          (a) =>
            (!where.verificationRequestId || a.verificationRequestId === where.verificationRequestId) &&
            (!where.status || a.status === where.status)
        );
        if (orderBy?.attemptNumber === "desc") {
          items = [...items].sort((a, b) => b.attemptNumber - a.attemptNumber);
        }
        return items[0] ? { ...items[0] } : null;
      },
      findMany: async ({ where, orderBy }: any) => {
        const items = verificationAttempts.filter((a) => !where?.userId || a.userId === where.userId);
        if (orderBy?.attemptNumber === "desc") {
          items.sort((a, b) => b.attemptNumber - a.attemptNumber);
        }
        return items.map((a) => ({ ...a }));
      },
      create: async ({ data }: any) => {
        const conflict = verificationAttempts.some(
          (a) =>
            a.verificationRequestId === data.verificationRequestId &&
            a.attemptNumber === data.attemptNumber
        );
        if (conflict) {
          const err: any = new Error("Unique constraint failed");
          err.code = "P2002";
          throw err;
        }
        const now = new Date();
        const created: MockVerificationAttempt = {
          id: `att-${crypto.randomUUID()}`,
          verificationRequestId: data.verificationRequestId,
          userId: data.userId,
          attemptNumber: data.attemptNumber,
          status: data.status ?? VerificationStatus.PENDING,
          nicFormat: data.nicFormat ?? null,
          dobMatch: data.dobMatch ?? null,
          rejectionReason: data.rejectionReason ?? null,
          checklistResult: data.checklistResult ?? null,
          reviewerId: data.reviewerId ?? null,
          submittedAt: data.submittedAt ?? now,
          reviewedAt: data.reviewedAt ?? null,
          createdAt: now,
          updatedAt: now
        };
        verificationAttempts.push(created);
        return { ...created };
      },
      update: async ({ where, data }: any) => {
        const target = verificationAttempts.find((a) => a.id === where.id);
        if (!target) throw new Error("Attempt not found");
        Object.assign(target, data, { updatedAt: new Date() });
        return { ...target };
      }
    },
    uploadedFile: {
      findUnique: async ({ where }: any) => {
        return uploadedFiles.get(where.id) || null;
      },
      createMany: async ({ data }: any) => {
        for (const row of data) {
          const id = `file-${crypto.randomUUID()}`;
          uploadedFiles.set(id, {
            id,
            key: row.key,
            originalName: row.originalName,
            mimeType: row.mimeType,
            size: row.size,
            category: row.category,
            entityType: row.entityType ?? null,
            entityId: row.entityId ?? null,
            uploaderId: row.uploaderId,
            createdAt: new Date()
          });
        }
        return { count: data.length };
      },
      deleteMany: async ({ where }: any) => {
        const keys = new Set(where?.key?.in || []);
        let count = 0;
        for (const [id, file] of uploadedFiles.entries()) {
          if (keys.has(file.key)) {
            uploadedFiles.delete(id);
            count++;
          }
        }
        return { count };
      },
      delete: async ({ where }: any) => {
        uploadedFiles.delete(where.id);
        return {};
      }
    },
    $transaction: async <T>(callback: (tx: any) => Promise<T>): Promise<T> => {
      // Serialize concurrent transactions just like PostgreSQL row locks on VerificationRequest
      const run = txChain.then(() => callback(prismaMock));
      txChain = run.catch(() => {});
      return run;
    }
  };

  const s3Mock = {
    validateUpload,
    uploadToS3: async (file: Express.Multer.File, category: string, userId: string) => {
      validateUpload(file);
      const key = `${category}/${userId}/${crypto.randomUUID()}-${file.originalname}`;
      s3Objects.set(key, file.buffer);
      return {
        key,
        originalName: file.originalname,
        mimeType: file.mimetype,
        size: file.buffer.length,
        bucket: "mock-rakiya-bucket"
      };
    },
    deleteFromS3: async (key: string) => {
      s3Objects.delete(key);
    },
    createPresignedGetUrl: async (key: string, expiresInSeconds = 900) => {
      return `https://mock-s3.local/${encodeURIComponent(key)}?X-Amz-Expires=${expiresInSeconds}&X-Amz-Signature=mock`;
    }
  };

  const authMiddleware = (req: Request, res: Response, next: NextFunction) => {
    const testUserId = req.header("x-test-user-id");
    if (!testUserId) {
      return res.status(401).json({ error: "Authentication required" });
    }
    const u = users.get(testUserId);
    if (!u) {
      return res.status(401).json({ error: "User not found" });
    }
    const authUser: AuthenticatedUser = {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      roles: u.roles,
      isVerified: u.isVerified,
      preferredLanguage: u.preferredLanguage
    };
    req.user = authUser;
    return next();
  };

  const app = express();
  app.use(express.json());
  app.use(
    "/api/verification",
    createVerificationRouter({
      prisma: prismaMock as unknown as PrismaClient,
      authenticate: authMiddleware,
      s3: s3Mock,
      auditLogger: async (_prisma, params) => {
        auditEvents.push(params);
      },
      notifier: async (_prisma, params) => {
        notifications.push(params);
        return undefined;
      }
    })
  );
  app.use(
    "/api/uploads",
    createUploadRouter({
      prisma: prismaMock as unknown as PrismaClient,
      authenticate: authMiddleware,
      s3: s3Mock
    })
  );
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || 500;
    return res.status(status).json({ error: err.message || "Internal error" });
  });

  return {
    app,
    users,
    verificationRequests,
    verificationAttempts,
    uploadedFiles,
    s3Objects,
    auditEvents,
    notifications
  };
}

async function withServer<T>(
  app: express.Express,
  fn: (baseUrl: string) => Promise<T>
): Promise<T> {
  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    return await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test("SCRUM-27 & SCRUM-75 (TC-01 to TC-13): enforces Verifier-only unmasked NIC & private document access", async () => {
  const harness = createTestHarness();

  await withServer(harness.app, async (baseUrl) => {
    // TC-06: Unauthenticated user receives HTTP 401
    for (const path of [
      "/api/verification/queue",
      "/api/verification/my-status",
      "/api/verification/history",
      "/api/verification/document/vr-employer-1/gramaNiladhariDoc",
      "/api/uploads/file-employer-1/presigned"
    ]) {
      const res = await fetch(`${baseUrl}${path}`, { redirect: "manual" });
      assert.equal(res.status, 401, `Expected 401 for unauthenticated ${path}`);
    }

    // TC-01: Verifier receives full decrypted NIC and safe document endpoints
    const verifierRes = await fetch(`${baseUrl}/api/verification/queue?status=PENDING`, {
      headers: { "x-test-user-id": "verifier-1" }
    });
    assert.equal(verifierRes.status, 200);
    const verifierBody: any = await verifierRes.json();
    assert.equal(verifierBody.queue.length, 1);
    assert.equal(verifierBody.queue[0].rawNic, "991234567V");
    assert.equal(verifierBody.queue[0].maskedNic, "*******67V");
    assert.equal(
      verifierBody.queue[0].gramaNiladhariDocUrl,
      "/api/verification/document/vr-employer-1/gramaNiladhariDoc"
    );

    // TC-02 & TC-12: Admin receives masked NIC only; rawNic & document URLs omitted completely
    const adminRes = await fetch(`${baseUrl}/api/verification/queue?status=PENDING`, {
      headers: { "x-test-user-id": "admin-1" }
    });
    assert.equal(adminRes.status, 200);
    const adminBody: any = await adminRes.json();
    assert.equal(adminBody.queue.length, 1);
    const adminItem = adminBody.queue[0];
    assert.equal(adminItem.maskedNic, "*******67V");
    assert.equal("rawNic" in adminItem, false, "Admin must not receive rawNic field");
    assert.equal("encryptedNic" in adminItem, false, "Admin must not receive encryptedNic");
    assert.equal("gramaNiladhariDocUrl" in adminItem, false, "Admin must not receive GN doc URL");
    assert.equal("businessRegDocUrl" in adminItem, false, "Admin must not receive BR doc URL");
    assert.equal("institutionDocUrl" in adminItem, false, "Admin must not receive institution doc URL");
    assert.equal(adminItem.hasGramaNiladhariDoc, true);
    assert.equal(JSON.stringify(adminBody).includes("991234567V"), false);

    // TC-03, TC-04, TC-05, TC-07: Non-Verifier/Non-Admin roles denied 403 on queue
    for (const userId of ["entrepreneur-1", "employer-1", "jobseeker-1", "funder-1"]) {
      const res = await fetch(`${baseUrl}/api/verification/queue?status=PENDING`, {
        headers: { "x-test-user-id": userId }
      });
      assert.equal(res.status, 403, `Expected 403 on queue for ${userId}`);
    }

    // TC-08: Verifier can obtain short-lived presigned S3 document URL
    const verifierDocRes = await fetch(
      `${baseUrl}/api/verification/document/vr-employer-1/gramaNiladhariDoc`,
      { headers: { "x-test-user-id": "verifier-1" }, redirect: "manual" }
    );
    assert.equal(verifierDocRes.status, 302);
    const location = verifierDocRes.headers.get("location") || "";
    assert.ok(location.includes("X-Amz-Expires=300"));

    const verifierUploadRes = await fetch(`${baseUrl}/api/uploads/file-employer-1/presigned`, {
      headers: { "x-test-user-id": "verifier-1" },
      redirect: "manual"
    });
    assert.equal(verifierUploadRes.status, 302);

    // TC-09: Admin is denied 403 when requesting private verification documents
    const adminDocRes = await fetch(
      `${baseUrl}/api/verification/document/vr-employer-1/gramaNiladhariDoc`,
      { headers: { "x-test-user-id": "admin-1" }, redirect: "manual" }
    );
    assert.equal(adminDocRes.status, 403);

    const adminBrRes = await fetch(
      `${baseUrl}/api/verification/document/vr-employer-1/businessRegDoc`,
      { headers: { "x-test-user-id": "admin-1" }, redirect: "manual" }
    );
    assert.equal(adminBrRes.status, 403);

    const adminUploadRes = await fetch(`${baseUrl}/api/uploads/file-employer-1/presigned`, {
      headers: { "x-test-user-id": "admin-1" },
      redirect: "manual"
    });
    assert.equal(adminUploadRes.status, 403);

    const adminDeleteVerificationUpload = await fetch(`${baseUrl}/api/uploads/file-employer-1`, {
      method: "DELETE",
      headers: { "x-test-user-id": "admin-1" }
    });
    assert.equal(adminDeleteVerificationUpload.status, 403);

    // TC-10: Other users manipulating file ID or verification ID are denied 403
    for (const userId of ["entrepreneur-1", "jobseeker-1", "funder-1"]) {
      const otherDocRes = await fetch(
        `${baseUrl}/api/verification/document/vr-employer-1/gramaNiladhariDoc`,
        { headers: { "x-test-user-id": userId }, redirect: "manual" }
      );
      assert.equal(otherDocRes.status, 403, `Expected 403 on document IDOR for ${userId}`);

      const otherUploadRes = await fetch(`${baseUrl}/api/uploads/file-employer-1/presigned`, {
        headers: { "x-test-user-id": userId },
        redirect: "manual"
      });
      assert.equal(otherUploadRes.status, 403, `Expected 403 on upload IDOR for ${userId}`);
    }

    // TC-12: Owner's my-status omits plaintext NIC and raw S3 keys
    const myStatusRes = await fetch(`${baseUrl}/api/verification/my-status`, {
      headers: { "x-test-user-id": "employer-1" }
    });
    assert.equal(myStatusRes.status, 200);
    const myStatusBody: any = await myStatusRes.json();
    assert.equal("rawNic" in myStatusBody.verification, false);
    assert.equal("gramaNiladhariDocUrl" in myStatusBody.verification, false);
    assert.equal(myStatusBody.verification.hasGramaNiladhariDoc, true);
    // TC-13: Admin retains legitimate non-sensitive permissions and status visibility
    assert.equal(isAuthorizedVerificationDocumentReviewer([Role.Admin]), false);
    assert.equal(isAuthorizedVerificationDocumentReviewer([Role.Verifier]), true);
    assert.equal(adminItem.status, "PENDING");
    assert.equal(adminItem.dobMatch, true);
  });
});

test("SCRUM-142 (TC-14 to TC-25): multi-attempt rejection, resubmission, history retention, upload validation, and concurrency", async () => {
  const harness = createTestHarness();

  await withServer(harness.app, async (baseUrl) => {
    const validPdf = new Blob([Buffer.from("%PDF-1.4\nvalid-document\n%%EOF\n")], {
      type: "application/pdf"
    });
    const invalidFile = new Blob([Buffer.from("plain text masquerading as pdf")], {
      type: "application/pdf"
    });

    // TC-23: Invalid file signature returns HTTP 400 validation error
    const badForm = new FormData();
    badForm.append("nicNumber", "199912345678");
    badForm.append("gramaNiladhariDoc", invalidFile, "bad.pdf");
    const badUploadRes = await fetch(`${baseUrl}/api/verification/submit`, {
      method: "POST",
      headers: { "x-test-user-id": "entrepreneur-1" },
      body: badForm
    });
    assert.equal(badUploadRes.status, 400);

    // TC-23b: Unsupported extension returns HTTP 400 validation error
    const badExtForm = new FormData();
    badExtForm.append("nicNumber", "199912345678");
    badExtForm.append("gramaNiladhariDoc", new Blob(["hello"], { type: "text/plain" }), "notes.txt");
    const badExtRes = await fetch(`${baseUrl}/api/verification/submit`, {
      method: "POST",
      headers: { "x-test-user-id": "entrepreneur-1" },
      body: badExtForm
    });
    assert.equal(badExtRes.status, 400);

    // Attempt 1 submission (valid test document + new-format NIC)
    const form1 = new FormData();
    form1.append("nicNumber", "199912345678");
    form1.append("gramaNiladhariDoc", validPdf, "gn-attempt1.pdf");
    const submit1Res = await fetch(`${baseUrl}/api/verification/submit`, {
      method: "POST",
      headers: { "x-test-user-id": "entrepreneur-1" },
      body: form1
    });
    assert.equal(submit1Res.status, 201);
    const submit1Body: any = await submit1Res.json();
    assert.equal(submit1Body.attemptNumber, 1);

    const entrepreneurReq = Array.from(harness.verificationRequests.values()).find(
      (r) => r.userId === "entrepreneur-1"
    )!;
    assert.ok(entrepreneurReq);

    // TC-15: Verifier rejects without a reason -> HTTP 400
    const missingReasonRes = await fetch(
      `${baseUrl}/api/verification/${entrepreneurReq.id}/review`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-test-user-id": "verifier-1"
        },
        body: JSON.stringify({ decision: "REJECT", rejectionReason: "   " })
      }
    );
    assert.equal(missingReasonRes.status, 400);

    // TC-14: Verifier rejects Attempt 1 with reason
    const reject1Res = await fetch(`${baseUrl}/api/verification/${entrepreneurReq.id}/review`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-test-user-id": "verifier-1"
      },
      body: JSON.stringify({
        decision: "REJECT",
        rejectionReason: "GN certificate missing"
      })
    });
    assert.equal(reject1Res.status, 200);
    assert.equal(entrepreneurReq.status, VerificationStatus.REJECTED);

    // TC-16: Rejected user views own rejection reason
    const statusAfterReject1: any = await (
      await fetch(`${baseUrl}/api/verification/my-status`, {
        headers: { "x-test-user-id": "entrepreneur-1" }
      })
    ).json();
    assert.equal(statusAfterReject1.verification.status, "REJECTED");
    assert.equal(statusAfterReject1.verification.rejectionReason, "GN certificate missing");
    assert.equal(statusAfterReject1.history.length, 1);

    // TC-17, TC-18, TC-24: User resubmits corrected valid document; Attempt 1 rejection retained
    const form2 = new FormData();
    form2.append("nicNumber", "199912345678");
    form2.append("gramaNiladhariDoc", validPdf, "gn-attempt2.pdf");
    const submit2Res = await fetch(`${baseUrl}/api/verification/submit`, {
      method: "POST",
      headers: { "x-test-user-id": "entrepreneur-1" },
      body: form2
    });
    assert.equal(submit2Res.status, 201);
    const submit2Body: any = await submit2Res.json();
    assert.equal(submit2Body.status, "PENDING");
    assert.equal(submit2Body.attemptNumber, 2);

    // TC-19: Verifier rejects Attempt 2; both rejection decisions retained
    const reject2Res = await fetch(`${baseUrl}/api/verification/${entrepreneurReq.id}/review`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-test-user-id": "verifier-1"
      },
      body: JSON.stringify({
        decision: "REJECT",
        rejectionReason: "Document unclear"
      })
    });
    assert.equal(reject2Res.status, 200);

    // Attempt 3 resubmission & approval
    const form3 = new FormData();
    form3.append("nicNumber", "199912345678");
    form3.append("gramaNiladhariDoc", validPdf, "gn-attempt3.pdf");
    const submit3Res = await fetch(`${baseUrl}/api/verification/submit`, {
      method: "POST",
      headers: { "x-test-user-id": "entrepreneur-1" },
      body: form3
    });
    assert.equal(submit3Res.status, 201);
    assert.equal(((await submit3Res.json()) as any).attemptNumber, 3);

    // TC-25: Concurrent conflicting review decisions (APPROVE vs REJECT) -> one succeeds, second returns 409
    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/verification/${entrepreneurReq.id}/review`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-test-user-id": "verifier-1"
        },
        body: JSON.stringify({ decision: "APPROVE" })
      }),
      fetch(`${baseUrl}/api/verification/${entrepreneurReq.id}/review`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-test-user-id": "verifier-1"
        },
        body: JSON.stringify({ decision: "REJECT", rejectionReason: "Conflicting late reject" })
      })
    ]);
    assert.deepEqual([r1.status, r2.status].sort(), [200, 409]);

    // TC-20 & TC-22: Approved status + all 3 attempts persisted latest-first on subsequent fetch
    const finalStatusRes = await fetch(`${baseUrl}/api/verification/my-status`, {
      headers: { "x-test-user-id": "entrepreneur-1" }
    });
    assert.equal(finalStatusRes.status, 200);
    const finalBody: any = await finalStatusRes.json();
    assert.equal(finalBody.verification.status, "APPROVED");
    assert.equal(harness.users.get("entrepreneur-1")!.isVerified, true);
    assert.equal(finalBody.history.length, 3);
    assert.deepEqual(
      finalBody.history.map((a: any) => ({
        attemptNumber: a.attemptNumber,
        status: a.status,
        rejectionReason: a.rejectionReason
      })),
      [
        { attemptNumber: 3, status: "APPROVED", rejectionReason: null },
        { attemptNumber: 2, status: "REJECTED", rejectionReason: "Document unclear" },
        { attemptNumber: 1, status: "REJECTED", rejectionReason: "GN certificate missing" }
      ]
    );
    assert.equal(JSON.stringify(finalBody.history).includes("199912345678"), false);

    // TC-21: Another user cannot access entrepreneur-1's verification history
    const idorHistoryRes = await fetch(`${baseUrl}/api/verification/${entrepreneurReq.id}/history`, {
      headers: { "x-test-user-id": "employer-1" }
    });
    assert.equal(idorHistoryRes.status, 403);

    // Owner CAN access their own history endpoint
    const ownHistoryRes = await fetch(`${baseUrl}/api/verification/${entrepreneurReq.id}/history`, {
      headers: { "x-test-user-id": "entrepreneur-1" }
    });
    assert.equal(ownHistoryRes.status, 200);
    const ownHistoryBody: any = await ownHistoryRes.json();
    assert.equal(ownHistoryBody.history.length, 3);
    assert.equal("reviewerId" in ownHistoryBody.history[0], false);
  });
});

after(() => {
  if (originalKey === undefined) delete process.env.ENCRYPTION_KEY;
  else process.env.ENCRYPTION_KEY = originalKey;
});
