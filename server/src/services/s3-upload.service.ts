import crypto from "crypto";
import path from "path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { s3, S3_BUCKET_NAME } from "../config/s3";

export type UploadCategory =
  | "users"
  | "profiles"
  | "verification"
  | "applications"
  | "business-documents"
  | "pitch-documents";

const allowedTypes: Record<string, string[]> = {
  ".pdf": ["application/pdf"],
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".png": ["image/png"]
};

function hasExpectedFileSignature(extension: string, buffer: Buffer): boolean {
  if (extension === ".pdf") {
    return buffer.subarray(0, 1024).indexOf("%PDF-", 0, "ascii") >= 0;
  }
  if (extension === ".jpg" || extension === ".jpeg") {
    return buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff;
  }
  if (extension === ".png") {
    return buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  return false;
}

export interface UploadedFileMetadata {
  key: string;
  originalName: string;
  mimeType: string;
  size: number;
  bucket: string;
}

function sanitizeCategory(category: string): UploadCategory {
  const categories: UploadCategory[] = [
    "users",
    "profiles",
    "verification",
    "applications",
    "business-documents",
    "pitch-documents"
  ];
  if (!categories.includes(category as UploadCategory)) {
    throw new Error("Invalid upload category");
  }
  return category as UploadCategory;
}

export function validateUpload(
  file: Express.Multer.File,
  maxSizeBytes = 5 * 1024 * 1024
): void {
  if (!file?.buffer || file.buffer.length === 0) {
    throw new Error("The uploaded file is empty");
  }
  if (file.size > maxSizeBytes) {
    throw new Error(`File exceeds the ${Math.round(maxSizeBytes / 1024 / 1024)} MB size limit`);
  }
  if (file.size !== file.buffer.length) {
    throw new Error("Uploaded file size does not match its content");
  }

  const extension = path.extname(file.originalname).toLowerCase();
  const mimeTypes = allowedTypes[extension];
  if (!mimeTypes || !mimeTypes.includes(file.mimetype.toLowerCase())) {
    throw new Error("Only PDF, JPG, JPEG, and PNG files are accepted");
  }
  if (!hasExpectedFileSignature(extension, file.buffer)) {
    throw new Error("File content does not match its extension");
  }
  if (file.originalname.includes("\u0000")) {
    throw new Error("Invalid filename");
  }
}

export async function uploadToS3(
  file: Express.Multer.File,
  category: UploadCategory,
  userId: string,
  maxSizeBytes = 5 * 1024 * 1024
): Promise<UploadedFileMetadata> {
  validateUpload(file, maxSizeBytes);
  const safeCategory = sanitizeCategory(category);
  const extension = path.extname(file.originalname).toLowerCase();
  const baseName =
    path.basename(file.originalname, extension).replace(/[^a-zA-Z0-9-_]/g, "-").slice(0, 80) ||
    "file";
  const key = `${safeCategory}/${userId}/${crypto.randomUUID()}-${baseName}${extension}`;

  await s3.send(
    new PutObjectCommand({
      Bucket: S3_BUCKET_NAME,
      Key: key,
      Body: file.buffer,
      ContentType: file.mimetype,
      Metadata: {
        "original-name": encodeURIComponent(file.originalname)
      },
      ServerSideEncryption: "AES256"
    })
  );

  return {
    key,
    originalName: file.originalname,
    mimeType: file.mimetype,
    size: file.buffer.length,
    bucket: S3_BUCKET_NAME
  };
}

export async function deleteFromS3(key: string): Promise<void> {
  if (!key || key.startsWith("/") || key.includes("..")) {
    throw new Error("Invalid S3 object key");
  }
  await s3.send(
    new DeleteObjectCommand({
      Bucket: S3_BUCKET_NAME,
      Key: key
    })
  );
}

export async function createPresignedGetUrl(
  key: string,
  expiresInSeconds = 900
): Promise<string> {
  if (!key || key.startsWith("/") || key.includes("..")) {
    throw new Error("Invalid S3 object key");
  }
  return getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket: S3_BUCKET_NAME,
      Key: key,
      ResponseContentDisposition: "inline"
    }),
    { expiresIn: expiresInSeconds }
  );
}
