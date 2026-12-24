ALTER TABLE "Study" ADD COLUMN "subcategory" TEXT NOT NULL DEFAULT '',
ADD COLUMN "tags" TEXT NOT NULL DEFAULT '';

CREATE TYPE "CollectionKind" AS ENUM ('series', 'playlist');

CREATE TABLE "CuratedCollection" (
  "id" TEXT PRIMARY KEY,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "kind" "CollectionKind" NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "CollectionEntry" (
  "collectionId" TEXT NOT NULL REFERENCES "CuratedCollection"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "studyId" TEXT NOT NULL REFERENCES "Study"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "position" INTEGER NOT NULL,
  CONSTRAINT "CollectionEntry_pkey" PRIMARY KEY ("collectionId", "studyId")
);
CREATE UNIQUE INDEX "CollectionEntry_collectionId_position_key" ON "CollectionEntry"("collectionId", "position");
CREATE INDEX "CollectionEntry_studyId_idx" ON "CollectionEntry"("studyId");
