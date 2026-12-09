import assert from "node:assert/strict";
import { test } from "node:test";
import { Readable } from "stream";

process.env.AWS_REGION = process.env.AWS_REGION || "us-east-1";
process.env.AWS_S3_BUCKET_NAME = process.env.AWS_S3_BUCKET_NAME || "s3-upload-validation-tests";

const { validateUpload } = require("./s3-upload.service") as typeof import("./s3-upload.service");

function makeFile(
  originalname: string,
  mimetype: string,
  content: string | Buffer
): Express.Multer.File {
  const buffer = Buffer.isBuffer(content) ? content : Buffer.from(content);
  return {
    fieldname: "file",
    originalname,
    encoding: "7bit",
    mimetype,
    size: buffer.length,
    stream: Readable.from(buffer),
    destination: "",
    filename: originalname,
    path: "",
    buffer
  };
}

test("accepts files whose extension, MIME type, and signature agree", () => {
  assert.doesNotThrow(() =>
    validateUpload(makeFile("document.pdf", "application/pdf", "%PDF-1.7\ncontent"))
  );
  assert.doesNotThrow(() =>
    validateUpload(
      makeFile(
        "image.png",
        "image/png",
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
      )
    )
  );
});

test("rejects a supported extension and MIME type with mismatched content", () => {
  assert.throws(
    () => validateUpload(makeFile("document.pdf", "application/pdf", "not a PDF")),
    /content does not match/
  );
});

test("rejects unsupported MIME types and files over the configured limit", () => {
  assert.throws(
    () => validateUpload(makeFile("document.pdf", "image/png", "%PDF-1.7\ncontent")),
    /Only PDF, JPG, JPEG, and PNG/
  );
  assert.throws(
    () => validateUpload(makeFile("document.pdf", "application/pdf", "%PDF-1.7\ncontent"), 4),
    /exceeds/
  );
});
