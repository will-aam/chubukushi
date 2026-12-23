ALTER TABLE "Study" ADD COLUMN "cover" TEXT;
UPDATE "Study" SET "cover" = 'audio' WHERE "id" = 'leonel-brizola';
