export const defaultDatabaseSchema = "estudo_em_faixa";

export function withDatabaseSchema(connectionString?: string) {
  if (!connectionString) return undefined;
  const url = new URL(connectionString);
  if (!url.searchParams.get("schema")) url.searchParams.set("schema", defaultDatabaseSchema);
  return url.toString();
}
