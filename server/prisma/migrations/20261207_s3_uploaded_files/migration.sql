CREATE TABLE "UploadedFile" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "category" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "uploaderId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UploadedFile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UploadedFile_key_key" ON "UploadedFile"("key");
CREATE INDEX "UploadedFile_uploaderId_idx" ON "UploadedFile"("uploaderId");
CREATE INDEX "UploadedFile_entityType_entityId_idx" ON "UploadedFile"("entityType", "entityId");

ALTER TABLE "UploadedFile"
ADD CONSTRAINT "UploadedFile_uploaderId_fkey"
FOREIGN KEY ("uploaderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
