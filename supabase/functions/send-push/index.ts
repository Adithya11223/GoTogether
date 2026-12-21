import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5.9.6";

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

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
};

const ALLOWED_TARGET_ROUTES = new Set([
  "",
  "/",
  "/notifications",
  "/direct-messaging",
  "/voice-call",
  "/ride-details",
  "/booking-confirmed",
  "/manage-published-ride",
  "/trip-summary",
  "/(tabs)",
  "/(tabs)/trips",
  "/(tabs)/chat",
  "/(tabs)/publish",
  "/(tabs)/profile",
  "/verification-status",
]);

const EXPO_TOKEN_RE = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,120}\]$/;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 30;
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
    headers: { ...CORS_HEADERS, ...SECURITY_HEADERS, "Content-Type": "application/json" },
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
    return jsonResponse({ error: "Too many push requests. Please wait a minute." }, 429);
  }

  try {
    const body = (await req.json()) as {
      to?: string;
      title?: string;
      body?: string;
      channelId?: string;
      categoryId?: string;
      tag?: string;
      collapseId?: string;
      threadId?: string;
      ttl?: number;
      sticky?: boolean;
      data?: Record<string, unknown>;
    };

    const to = (body.to || "").trim();
    if (!EXPO_TOKEN_RE.test(to)) {
      return jsonResponse({ error: "Invalid Expo push token." }, 400);
    }

    const rawTitle = String(body.title || "").slice(0, 120);
    const messageBody = String(body.body || "").slice(0, 280);
    const channelId = ["trips", "chat", "calls", "calls_ring"].includes(
      String(body.channelId || "")
    )
      ? String(body.channelId)
      : "trips";

    if (!rawTitle || !messageBody) {
      return jsonResponse({ error: "Missing title or body." }, 400);
    }

    const rawData = (body.data && typeof body.data === "object" ? body.data : {}) as Record<
      string,
      unknown
    >;
    const rawRoute = typeof rawData.targetRoute === "string" ? rawData.targetRoute.trim() : "";
    const safeRoute = ALLOWED_TARGET_ROUTES.has(rawRoute) ? rawRoute : "/notifications";
    const data: Record<string, unknown> = {
      ...rawData,
      targetRoute: safeRoute,
    };
    const targetParams =
      data.targetParams && typeof data.targetParams === "object"
        ? (data.targetParams as Record<string, string>)
        : {};

    // Clean WhatsApp-style presentation even for already-installed Build 3 APKs
    let title = rawTitle;
    let resolvedBody = messageBody;
    let tag = typeof body.tag === "string" && body.tag ? body.tag : undefined;
    let collapseId =
      typeof body.collapseId === "string" && body.collapseId ? body.collapseId : undefined;
    let threadId = typeof body.threadId === "string" && body.threadId ? body.threadId : undefined;
    let categoryId =
      typeof body.categoryId === "string" && body.categoryId ? body.categoryId : undefined;
    let ttl = typeof body.ttl === "number" && body.ttl > 0 ? Math.min(body.ttl, 2419200) : undefined;
    let sticky = body.sticky === true ? true : undefined;

    if (channelId === "chat") {
      // Strip legacy "Message from " prefix so notifications show clean sender name like WhatsApp
      title = rawTitle.replace(/^Message from\s+/i, "").trim() || rawTitle;
      const convId = targetParams.conversationId;
      if (convId) {
        tag = tag || `chat-${convId}`;
        collapseId = collapseId || `chat-${convId}`;
        threadId = threadId || `chat-${convId}`;
      }
    } else if (channelId === "calls" || channelId === "calls_ring") {
      title = rawTitle.replace(/^Private ID Call from\s+/i, "").trim() || rawTitle;
      if (!/^Incoming/i.test(resolvedBody)) {
        resolvedBody = `Incoming Voice Call · ${resolvedBody.replace(/^Regarding\s+/i, "")}`;
      }
      categoryId = categoryId || "incoming_call";
      ttl = ttl ?? 45;
      sticky = true;
      const callId = targetParams.callId;
      if (callId) {
        tag = tag || `call-${callId}`;
        collapseId = collapseId || `call-${callId}`;
        threadId = threadId || `call-${callId}`;
      }
    }

    const expoPayload: Record<string, unknown> = {
      to,
      title,
      body: resolvedBody,
      sound: channelId === "calls_ring" ? "incoming_ringtone.wav" : "default",
      priority: "high",
      channelId,
      data,
    };
    if (tag) expoPayload.tag = tag;
    if (collapseId) expoPayload.collapseId = collapseId;
    if (threadId) expoPayload.threadId = threadId;
    if (categoryId) expoPayload.categoryId = categoryId;
    if (ttl !== undefined) expoPayload.ttl = ttl;
    if (sticky) expoPayload.sticky = true;

    const expoRes = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-encoding": "gzip, deflate",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(expoPayload),
    });

    const result = await expoRes.json().catch(() => ({}));
    return jsonResponse({ ok: expoRes.ok, result }, expoRes.ok ? 200 : 502);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Push dispatch failed";
    return jsonResponse({ error: message }, 500);
  }
});
