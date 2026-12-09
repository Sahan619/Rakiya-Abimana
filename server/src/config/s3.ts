import { S3Client } from "@aws-sdk/client-s3";
import dotenv from "dotenv";

dotenv.config();

const region = process.env.AWS_REGION;
const bucketName = process.env.AWS_S3_BUCKET_NAME;

if (!region) {
  throw new Error("Missing environment variable: AWS_REGION");
}

if (!bucketName) {
  throw new Error("Missing environment variable: AWS_S3_BUCKET_NAME");
}

const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;

if (Boolean(accessKeyId) !== Boolean(secretAccessKey)) {
  throw new Error("Both AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY must be configured together");
}

export const s3 = new S3Client({
  region,
  ...(accessKeyId && secretAccessKey
    ? { credentials: { accessKeyId, secretAccessKey } }
    : {})
});

export const S3_BUCKET_NAME = bucketName;
