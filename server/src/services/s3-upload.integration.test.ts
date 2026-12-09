import assert from "node:assert/strict";
import crypto from "crypto";
import { Readable } from "stream";
import {
  createPresignedGetUrl,
  deleteFromS3,
  uploadToS3
} from "./s3-upload.service";

async function runS3SmokeTest(): Promise<void> {
  const body = Buffer.from("%PDF-1.4\nS3 integration smoke test\n%%EOF\n");
  const file: Express.Multer.File = {
    fieldname: "file",
    originalname: "s3-smoke-test.pdf",
    encoding: "7bit",
    mimetype: "application/pdf",
    size: body.length,
    stream: Readable.from(body),
    destination: "",
    filename: "",
    path: "",
    buffer: body
  };
  const testUserId = `s3-smoke-${crypto.randomUUID()}`;
  let objectKey: string | undefined;

  try {
    const uploaded = await uploadToS3(file, "users", testUserId, 1024);
    objectKey = uploaded.key;

    const response = await fetch(await createPresignedGetUrl(objectKey, 60));
    assert.equal(response.status, 200, "presigned object read should succeed");
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), body);

    await deleteFromS3(objectKey);
    objectKey = undefined;
    console.log("S3 integration smoke test passed: upload, presigned read, and delete.");
  } finally {
    if (objectKey) {
      try {
        await deleteFromS3(objectKey);
      } catch {
        console.error(`Cleanup failed for test object: ${objectKey}`);
        throw new Error("S3 smoke-test cleanup failed");
      }
    }
  }
}

runS3SmokeTest().catch((error: unknown) => {
  const errorType = error instanceof Error ? error.name : "UnknownError";
  console.error(
    `S3 integration smoke test failed (${errorType}); check AWS credentials, bucket configuration, and IAM permissions.`
  );
  process.exitCode = 1;
});
