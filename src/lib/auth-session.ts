import { createHmac, timingSafeEqual } from "crypto";

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

type SessionPayload = {
  userId: string;
  username: string;
  agentId: string;
  agentName: string;
  isAdmin: boolean;
  iat: number;
  exp: number;
};

const base64UrlEncode = (value: string | Buffer) => {
  return Buffer.from(value).toString("base64url");
};

const base64UrlDecode = (value: string) => {
  return Buffer.from(value, "base64url");
};

const getSessionSecret = () => {
  return process.env.SESSION_SECRET || "ticket-dashboard-dev-session-secret";
};

const sign = (value: string) => {
  return createHmac("sha256", getSessionSecret()).update(value).digest("base64url");
};

const toJwt = (payload: SessionPayload) => {
  const headerBase64 = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payloadBase64 = base64UrlEncode(JSON.stringify(payload));
  const unsignedToken = `${headerBase64}.${payloadBase64}`;
  const signature = sign(unsignedToken);
  return `${unsignedToken}.${signature}`;
};

const getTokenFromAuthorizationHeader = (request: Request) => {
  const authorizationHeader = request.headers.get("authorization");
  if (!authorizationHeader) return null;

  const [scheme, token] = authorizationHeader.split(" ");
  if (!scheme || !token) return null;
  if (scheme.toLowerCase() !== "bearer") return null;

  return token;
};

export const createSessionToken = ({
  userId,
  username,
  agentId,
  agentName,
  isAdmin,
}: Omit<SessionPayload, "iat" | "exp">) => {
  const iat = Math.floor(Date.now() / 1000);
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS;
  return toJwt({ userId, username, agentId, agentName, isAdmin, iat, exp } satisfies SessionPayload);
};

export const readSessionFromRequest = (request: Request) => {
  const token = getTokenFromAuthorizationHeader(request);
  if (!token) return null;

  const [headerBase64, payloadBase64, signature] = token.split(".");
  if (!headerBase64 || !payloadBase64 || !signature) return null;

  const expectedSignature = sign(`${headerBase64}.${payloadBase64}`);
  const incoming = Buffer.from(signature, "utf8");
  const expected = Buffer.from(expectedSignature, "utf8");

  if (incoming.length !== expected.length || !timingSafeEqual(incoming, expected)) {
    return null;
  }

  try {
    const header = JSON.parse(base64UrlDecode(headerBase64).toString("utf8")) as {
      alg?: string;
      typ?: string;
    };
    if (header.alg !== "HS256" || header.typ !== "JWT") {
      return null;
    }

    const payload = JSON.parse(base64UrlDecode(payloadBase64).toString("utf8")) as SessionPayload;
    if (!payload?.userId || typeof payload.exp !== "number") {
      return null;
    }

    if (payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
};
