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

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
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

  try {
    const body = (await req.json()) as {
      to?: string;
      title?: string;
      body?: string;
      channelId?: string;
      data?: Record<string, unknown>;
    };

    const to = (body.to || "").trim();
    if (!to.startsWith("ExponentPushToken[") && !to.startsWith("ExpoPushToken[")) {
      return jsonResponse({ error: "Invalid Expo push token." }, 400);
    }

    const title = String(body.title || "").slice(0, 120);
    const messageBody = String(body.body || "").slice(0, 280);
    const channelId = ["trips", "chat", "calls"].includes(String(body.channelId || ""))
      ? String(body.channelId)
      : "trips";

    if (!title || !messageBody) {
      return jsonResponse({ error: "Missing title or body." }, 400);
    }

    const expoRes = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-encoding": "gzip, deflate",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        to,
        title,
        body: messageBody,
        sound: "default",
        priority: "high",
        channelId,
        data: body.data ?? {},
      }),
    });

    const result = await expoRes.json().catch(() => ({}));
    return jsonResponse({ ok: expoRes.ok, result }, expoRes.ok ? 200 : 502);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Push dispatch failed";
    return jsonResponse({ error: message }, 500);
  }
});
