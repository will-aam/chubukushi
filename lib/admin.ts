import { createHash, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

const cookieName = "estudo_admin";
const sessionDuration = 12 * 60 * 60;
const issuer = "estudo-em-faixa";
const audience = "admin";

function adminKey() {
  const key = process.env.STUDY_ADMIN_KEY;
  return key && Buffer.byteLength(key) >= 32 ? key : undefined;
}

function signingKey(key: string) {
  return createHash("sha256").update("estudo-em-faixa/session:").update(key).digest();
}

export function adminConfigured() {
  return Boolean(adminKey());
}

export async function isAdmin() {
  const key = adminKey();
  if (!key) return false;
  const token = (await cookies()).get(cookieName)?.value;
  if (!token) return false;

  try {
    const { payload } = await jwtVerify(token, signingKey(key), {
      algorithms: ["HS256"], issuer, audience, requiredClaims: ["exp", "sub"],
    });
    return payload.sub === "owner";
  } catch {
    return false;
  }
}

export async function signIn(input: FormDataEntryValue | null) {
  const key = adminKey();
  if (!key || typeof input !== "string" || input.length > 512) return false;
  const hash = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(hash(input), hash(key))) return false;

  const session = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject("owner")
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + sessionDuration)
    .sign(signingKey(key));

  (await cookies()).set(cookieName, session, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: sessionDuration,
  });
  return true;
}

export async function signOut() {
  (await cookies()).delete(cookieName);
}

export async function denyUnauthorizedMutation(request: Request) {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin") {
    return Response.json({ message: "Ação permitida apenas no próprio site." }, { status: 403 });
  }
  if (!(await isAdmin())) {
    return Response.json({ message: "Entre em /admin para gerenciar os estudos." }, { status: 401 });
  }
  return null;
}
