import { PrismaNeon } from "@prisma/adapter-neon";
import { Prisma, PrismaClient } from "../generated/prisma/client";
import { defaultDatabaseSchema } from "./database-url";

const cache = globalThis as typeof globalThis & {
  faixaPrisma?: { connectionString: string; client: PrismaClient };
};

function databaseSchema(connectionString = process.env.DATABASE_URL) {
  return (connectionString && new URL(connectionString).searchParams.get("schema")) || defaultDatabaseSchema;
}

export function table(name: "Study" | "CuratedCollection" | "StudyDocument") {
  const schema = databaseSchema().replaceAll('"', '""');
  return Prisma.raw(`"${schema}"."${name}"`);
}

export function prisma() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Configure DATABASE_URL para conectar ao Neon.");
  // Next.js can keep the global cache during a hot reload of the generated client.
  if (cache.faixaPrisma?.connectionString !== connectionString || !(cache.faixaPrisma.client instanceof PrismaClient)) {
    cache.faixaPrisma = {
      connectionString,
      client: new PrismaClient({
        adapter: new PrismaNeon({ connectionString }, { schema: databaseSchema(connectionString) }),
      }),
    };
  }
  return cache.faixaPrisma.client;
}
