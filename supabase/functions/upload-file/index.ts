import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2.49.1";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5.9.6";

const FIREBASE_PROJECT_ID = Deno.env.get("FIREBASE_PROJECT_ID") || "gotogether-pool-2026";
const FIREBASE_ISSUER = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")
);

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const PUBLIC_BUCKET = "gotogether-media";
const PRIVATE_BUCKET = "gotogether-verifications";

const ALLOWED_MEDIA_MIME = new Map<string, string>([
  ["image/jpeg", "jpg"],
  ["image/jpg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

const ALLOWED_DOC_MIME = new Map<string, string>([
  ...ALLOWED_MEDIA_MIME,
  ["application/pdf", "pdf"],
]);

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-client-info, apikey, x-upload-purpose",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function verifyMagicBytes(bytes: Uint8Array, mime: string): boolean {
  if (bytes.byteLength < 12) return false;
  if (mime === "image/jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === "image/png") {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    );
  }
  if (mime === "image/webp") {
    return (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  if (mime === "application/pdf") {
    return (
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46
    );
  }
  return false;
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

function decodeBase64ToBytes(base64: string): Uint8Array {
  const clean = base64.includes(",") ? base64.split(",")[1] : base64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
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
    const contentType = (req.headers.get("content-type") || "").toLowerCase();
    let purpose = (req.headers.get("x-upload-purpose") || "").trim();
    let mime = "";
    let bytes: Uint8Array;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      purpose = String(formData.get("purpose") || purpose).trim();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return jsonResponse({ error: "Missing file field in multipart request." }, 400);
      }
      mime = (file.type || "image/jpeg").toLowerCase();
      bytes = new Uint8Array(await file.arrayBuffer());
    } else if (contentType.includes("application/json")) {
      const body = (await req.json()) as {
        purpose?: string;
        mimeType?: string;
        base64?: string;
      };
      purpose = String(body.purpose || purpose).trim();
      mime = String(body.mimeType || "image/jpeg").toLowerCase();
      if (!body.base64 || typeof body.base64 !== "string") {
        return jsonResponse({ error: "Missing base64 file data." }, 400);
      }
      if (body.base64.length > Math.ceil(MAX_BYTES * 1.45)) {
        return jsonResponse({ error: "File exceeds maximum allowed size of 5 MB." }, 413);
      }
      try {
        bytes = decodeBase64ToBytes(body.base64);
      } catch {
        return jsonResponse({ error: "Invalid base64 encoding." }, 400);
      }
    } else {
      // Raw binary upload (preferred on React Native / Expo SDK 58 — zero FormData issues!)
      mime = contentType.split(";")[0].trim() || "image/jpeg";
      bytes = new Uint8Array(await req.arrayBuffer());
    }

    if (bytes.byteLength < 100 || bytes.byteLength > MAX_BYTES) {
      return jsonResponse({ error: "File must be a valid image/document between 100 bytes and 5 MB." }, 400);
    }

    const isVerification = purpose === "verification_id" || purpose === "verification_dl";
    const allowedMap = isVerification ? ALLOWED_DOC_MIME : ALLOWED_MEDIA_MIME;
    const ext = allowedMap.get(mime);

    if (!ext) {
      return jsonResponse(
        {
          error: isVerification
            ? "Only JPG, PNG, WebP, or PDF documents are allowed."
            : "Only JPG, PNG, or WebP images are allowed.",
        },
        400
      );
    }

    const ts = Date.now();
    let bucket: string;
    let path: string;

    switch (purpose) {
      case "avatar":
        bucket = PUBLIC_BUCKET;
        path = `avatars/${uid}/${ts}.${ext}`;
        break;
      case "vehicle":
        bucket = PUBLIC_BUCKET;
        path = `vehicles/${uid}/${ts}.${ext}`;
        break;
      case "chat":
        bucket = PUBLIC_BUCKET;
        path = `chat/${uid}/${ts}.${ext}`;
        break;
      case "verification_id":
        bucket = PRIVATE_BUCKET;
        path = `${uid}/government_id_${ts}.${ext}`;
        break;
      case "verification_dl":
        bucket = PRIVATE_BUCKET;
        path = `${uid}/driver_license_${ts}.${ext}`;
        break;
      default:
        return jsonResponse({ error: "Invalid upload purpose." }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Server storage configuration missing." }, 500);
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const normalizedMime = mime === "image/jpg" ? "image/jpeg" : mime;
    if (!verifyMagicBytes(bytes, normalizedMime)) {
      return jsonResponse({ error: "File contents do not match the declared file type." }, 400);
    }

    const { error: uploadError } = await supabase.storage.from(bucket).upload(path, bytes, {
      contentType: normalizedMime,
      upsert: false,
    });

    if (uploadError) {
      return jsonResponse({ error: "Storage upload failed. Please try again." }, 500);
    }

    if (isVerification) {
      // Private bucket: never return a public URL for Aadhaar / Driving License documents
      return jsonResponse({
        url: `supabase://${bucket}/${path}`,
        bucket,
        path,
        isPrivate: true,
      });
    }

    const { data: publicData } = supabase.storage.from(bucket).getPublicUrl(path);
    return jsonResponse({
      url: publicData.publicUrl,
      bucket,
      path,
      isPrivate: false,
    });
  } catch {
    return jsonResponse({ error: "Upload failed. Please verify the file and try again." }, 500);
  }
});
