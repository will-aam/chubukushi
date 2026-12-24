import { AwsClient } from "aws4fetch";

function readConfig() {
  return {
    accountId: process.env.R2_ACCOUNT_ID?.trim() ?? "",
    bucket: process.env.R2_BUCKET?.trim() ?? "",
    accessKeyId: process.env.R2_ACCESS_KEY_ID?.trim() ?? "",
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY?.trim() ?? "",
  };
}

export function r2Configured(): boolean {
  const { accountId, bucket, accessKeyId, secretAccessKey } = readConfig();
  return Boolean(accountId && bucket && accessKeyId && secretAccessKey);
}

function getClient() {
  const { accountId, bucket, accessKeyId, secretAccessKey } = readConfig();
  if (!accountId || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error("Cloudflare R2 não está configurado.");
  }
  return {
    accountId,
    bucket,
    client: new AwsClient({
      accessKeyId,
      secretAccessKey,
      service: "s3",
      region: "auto",
    }),
  };
}

function r2EndpointUrl(key: string): URL {
  const { accountId, bucket } = readConfig();
  if (!accountId || !bucket) {
    throw new Error("Cloudflare R2 não está configurado.");
  }
  const encodedKey = key.split("/").map(encodeURIComponent).join("/");
  return new URL(`https://${accountId}.r2.cloudflarestorage.com/${encodeURIComponent(bucket)}/${encodedKey}`);
}

export async function signR2UploadUrl(key: string, contentType: string, expiresSeconds = 900): Promise<string> {
  const { client } = getClient();
  const url = r2EndpointUrl(key);
  url.searchParams.set("X-Amz-Expires", String(expiresSeconds));
  const signed = await client.sign(
    new Request(url, {
      method: "PUT",
      headers: { "Content-Type": contentType },
    }),
    { aws: { signQuery: true, allHeaders: true } },
  );
  return signed.url.toString();
}

export async function signR2ReadUrl(
  key: string,
  options?: { expiresSeconds?: number; contentDisposition?: string; cacheControl?: string },
): Promise<string> {
  const { client } = getClient();
  const url = r2EndpointUrl(key);
  url.searchParams.set("X-Amz-Expires", String(options?.expiresSeconds ?? 900));
  if (options?.contentDisposition) url.searchParams.set("response-content-disposition", options.contentDisposition);
  if (options?.cacheControl) url.searchParams.set("response-cache-control", options.cacheControl);
  const signed = await client.sign(
    new Request(url, { method: "GET" }),
    { aws: { signQuery: true } },
  );
  return signed.url.toString();
}

export async function headR2Object(key: string) {
  const { client } = getClient();
  const response = await client.fetch(r2EndpointUrl(key).toString(), { method: "HEAD" });
  if (!response.ok) return null;
  return {
    contentType: response.headers.get("content-type"),
    size: Number(response.headers.get("content-length") ?? 0),
  };
}

export async function fetchR2Object(key: string, range?: string | null) {
  const { client } = getClient();
  const response = await client.fetch(r2EndpointUrl(key).toString(), {
    headers: range && /^bytes=\d*-\d*$/.test(range) ? { range } : undefined,
    cache: "no-store",
  });
  return response.ok || response.status === 416 ? response : null;
}

export async function putR2Object(key: string, body: Uint8Array | Buffer, contentType: string) {
  const { client } = getClient();
  const response = await client.fetch(r2EndpointUrl(key).toString(), {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: new Uint8Array(body),
  });
  if (!response.ok) {
    throw new Error(`Falha ao enviar objeto para o R2 (HTTP ${response.status}).`);
  }
}

export async function deleteR2Object(key: string) {
  const { client } = getClient();
  const response = await client.fetch(r2EndpointUrl(key).toString(), { method: "DELETE" });
  if (!response.ok && response.status !== 404) {
    throw new Error(`Falha ao excluir objeto no R2 (HTTP ${response.status}).`);
  }
}
