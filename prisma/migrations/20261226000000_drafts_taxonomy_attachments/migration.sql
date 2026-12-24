ALTER TABLE "Study"
ADD COLUMN "published" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "pdfFile" TEXT,
ADD COLUMN "pdfName" TEXT,
ADD COLUMN "docxFile" TEXT,
ADD COLUMN "docxName" TEXT;

CREATE TABLE "TaxonomyEntry" (
  "category" TEXT NOT NULL,
  "subcategory" TEXT NOT NULL DEFAULT '',
  CONSTRAINT "TaxonomyEntry_pkey" PRIMARY KEY ("category", "subcategory")
);
