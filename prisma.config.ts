import { config } from "dotenv";
import { defineConfig } from "prisma/config";
import { withDatabaseSchema } from "./lib/database-url";

config({ path: [".env.local", ".env"], quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: withDatabaseSchema(process.env.DIRECT_URL || process.env.DATABASE_URL) },
});
