import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createRemoteJWKSet, jwtVerify, SignJWT } from "npm:jose@5.9.6";

const FIREBASE_PROJECT_ID = Deno.env.get("FIREBASE_PROJECT_ID") || "gotogether-pool-2026";
const FIREBASE_ISSUER = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")
);

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-client-info, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 20;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(uid: string): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(uid);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(uid, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (bucket.count >= RATE_LIMIT_MAX) return false;
  bucket.count += 1;
  return true;
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
      "Content-Type": "application/json",
    },
  });
}

async function verifyFirebaseToken(authHeader: string | null): Promise<string | null> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: FIREBASE_ISSUER,
      audience: FIREBASE_PROJECT_ID,
      algorithms: ["RS256"],
    });
    return typeof payload.sub === "string" && payload.sub.length > 0 ? payload.sub : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const uid = await verifyFirebaseToken(req.headers.get("Authorization"));
  if (!uid) {
    return jsonResponse({ error: "Unauthorized: valid Firebase ID token required." }, 401);
  }
  if (!checkRateLimit(uid)) {
    return jsonResponse({ error: "Too many call requests. Please wait a minute." }, 429);
  }

  const livekitUrl = Deno.env.get("LIVEKIT_URL")?.trim();
  const livekitApiKey = Deno.env.get("LIVEKIT_API_KEY")?.trim();
  const livekitApiSecret = Deno.env.get("LIVEKIT_API_SECRET")?.trim();
  if (!livekitUrl || !livekitApiKey || !livekitApiSecret) {
    return jsonResponse({ error: "LiveKit secrets not configured yet." }, 503);
  }

  try {
    const body = (await req.json()) as { roomName?: string };
    const roomName = (body.roomName || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
    if (!roomName || !roomName.startsWith("gt_") || roomName.length < 8) {
      return jsonResponse({ error: "Missing valid roomName." }, 400);
    }

    const secret = new TextEncoder().encode(livekitApiSecret);
    const maskedIdentity = `GT-${uid.slice(0, 8)}`;
    const nowSec = Math.floor(Date.now() / 1000);

    // LiveKit-compatible HS256 JWT (10 min expiry, audio-only private room)
    const token = await new SignJWT({
      video: {
        room: roomName,
        roomJoin: true,
        canPublish: true,
        canSubscribe: true,
      },
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer(livekitApiKey)
      .setSubject(maskedIdentity)
      .setIssuedAt(nowSec)
      .setNotBefore(nowSec - 10)
      .setExpirationTime(nowSec + 600)
      .sign(secret);

    return jsonResponse({ token, serverUrl: livekitUrl, roomName });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unable to mint call token";
    return jsonResponse({ error: message }, 500);
  }
});
