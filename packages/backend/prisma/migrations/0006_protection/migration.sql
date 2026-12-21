ALTER TABLE messages ADD COLUMN sealed BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN adultReviewedUntil DATETIME;
CREATE INDEX messages_sealed_idx ON messages(sealed, isDeleted);
CREATE TABLE "VaultCheck" ("id" INTEGER NOT NULL PRIMARY KEY,"proof" TEXT NOT NULL);
