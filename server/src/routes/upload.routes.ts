import { Router, Request, Response, RequestHandler } from "express";
import { PrismaClient, Role } from "@prisma/client";
import {
  authenticateToken,
  isAuthorizedVerificationDocumentReviewer
} from "../middleware/auth.middleware";
import { uploadMemoryFile } from "../middleware/upload.middleware";
import {
  createPresignedGetUrl,
  deleteFromS3,
  uploadToS3,
  UploadCategory
} from "../services/s3-upload.service";

export interface UploadRouterDeps {
  prisma?: PrismaClient;
  authenticate?: RequestHandler;
  s3?: {
    uploadToS3: typeof uploadToS3;
    deleteFromS3: typeof deleteFromS3;
    createPresignedGetUrl: typeof createPresignedGetUrl;
  };
}

export function createUploadRouter(deps: UploadRouterDeps = {}) {
  const router = Router();
  const prisma = deps.prisma ?? new PrismaClient();
  const auth = deps.authenticate ?? authenticateToken;
  const s3 = deps.s3 ?? {
    uploadToS3,
    deleteFromS3,
    createPresignedGetUrl
  };

  router.post(
    "/:category",
    auth,
    uploadMemoryFile.single("file"),
    async (req: Request, res: Response) => {
      if (!req.file) {
        return res.status(400).json({ error: "A file is required" });
      }

      try {
        const uploaded = await s3.uploadToS3(
          req.file,
          req.params.category as UploadCategory,
          req.user!.id
        );

        try {
          const record = await prisma.uploadedFile.create({
            data: {
              key: uploaded.key,
              originalName: uploaded.originalName,
              mimeType: uploaded.mimeType,
              size: uploaded.size,
              category: req.params.category,
              uploaderId: req.user!.id
            }
          });

          return res.status(201).json({
            id: record.id,
            key: record.key,
            originalName: record.originalName,
            mimeType: record.mimeType,
            size: record.size,
            category: record.category,
            createdAt: record.createdAt
          });
        } catch (databaseError) {
          await s3.deleteFromS3(uploaded.key);
          throw databaseError;
        }
      } catch (err: any) {
        const validationMessage =
          err?.message?.startsWith("Invalid") ||
          err?.message?.includes("accepted") ||
          err?.message?.includes("exceeds") ||
          err?.message?.includes("empty") ||
          err?.message?.includes("filename") ||
          err?.message?.includes("does not match");
        const status = validationMessage ? 400 : 500;
        return res.status(status).json({
          error: status === 400 ? err.message : "Failed to upload file"
        });
      }
    }
  );

  router.get("/:id/presigned", auth, async (req: Request, res: Response) => {
    try {
      const record = await prisma.uploadedFile.findUnique({
        where: { id: req.params.id }
      });
      if (!record) {
        return res.status(404).json({ error: "Uploaded file not found" });
      }

      const canReviewVerification =
        record.category === "verification" &&
        isAuthorizedVerificationDocumentReviewer(req.user!.roles);
      if (record.uploaderId !== req.user!.id && !canReviewVerification) {
        return res.status(403).json({ error: "Access denied" });
      }

      const expiresInSeconds = record.category === "verification" ? 300 : 900;
      res.setHeader("Cache-Control", "no-store, private");
      return res.redirect(await s3.createPresignedGetUrl(record.key, expiresInSeconds));
    } catch (err) {
      console.error("Presigned upload access error:", err);
      return res.status(500).json({ error: "Failed to access uploaded file" });
    }
  });

  router.delete("/:id", auth, async (req: Request, res: Response) => {
    try {
      const record = await prisma.uploadedFile.findUnique({
        where: { id: req.params.id }
      });
      if (!record) {
        return res.status(404).json({ error: "Uploaded file not found" });
      }
      if (record.category === "verification" && record.uploaderId !== req.user!.id) {
        return res.status(403).json({ error: "Access denied" });
      }
      if (record.uploaderId !== req.user!.id && !req.user!.roles.includes(Role.Admin)) {
        return res.status(403).json({ error: "Access denied" });
      }

      await s3.deleteFromS3(record.key);
      await prisma.uploadedFile.delete({ where: { id: record.id } });
      return res.status(204).send();
    } catch (err) {
      console.error("Uploaded file deletion error:", err);
      return res.status(500).json({ error: "Failed to delete uploaded file" });
    }
  });

  return router;
}

export default createUploadRouter();
