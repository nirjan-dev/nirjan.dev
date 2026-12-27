const localOrigins = new Set(["http://localhost:8787", "http://127.0.0.1:8787"]);
const consentVersion = "field-notes-monthly-v1";
const maxFormBytes = 4096;
const previewSecret = "1x0000000000000000000000000000000AA";
const tokenErrors = new Set(["missing-input-response", "invalid-input-response", "timeout-or-duplicate"]);

function redirect(site, outcome) {
  return new Response(null, {
    status: 303,
    headers: {
      Location: `${site}/newsletter/${outcome}`,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

function validEmail(email) {
  if (!email || email.length > 254) return false;
  const [local, domain, extra] = email.split("@");
  if (!domain || extra !== undefined || local.length > 64) return false;
  if (!/^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+$/i.test(local)) return false;
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
  return domain.includes(".") && domain.split(".").every((label) =>
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)
  );
}

async function verifyTurnstile(token, secret, local) {
  if (!token || token.length > 2048 || /\s/.test(token)) return "invalid";
  if (!local && (!secret || /^[123]x0+AA$/.test(secret))) return "unavailable";

  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret: local ? previewSecret : secret, response: token }),
    redirect: "manual",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return "unavailable";
  const verification = await response.json();
  if (verification.success !== true) {
    const errors = verification["error-codes"];
    return Array.isArray(errors) && errors.some((code) => tokenErrors.has(code))
      ? "invalid"
      : "unavailable";
  }
  // Cloudflare's test secret reports example.com and omits the action.
  if (!local && (verification.hostname !== "nirjan.dev" || verification.action !== "newsletter")) {
    return "invalid";
  }
  return null;
}

async function readForm(request) {
  if (!request.body || Number(request.headers.get("Content-Length")) > maxFormBytes) return null;

  // Chunked requests may have no Content-Length. Bound the stream before parsing.
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = "";
  for await (const chunk of request.body) {
    bytes += chunk.byteLength;
    if (bytes > maxFormBytes) return null;
    body += decoder.decode(chunk, { stream: true });
  }
  body += decoder.decode();
  if (/%(?![0-9a-f]{2})/i.test(body)) return null;

  const form = Object.create(null);
  for (const [key, value] of new URLSearchParams(body)) {
    if (key in form || /[\p{Cc}\uFFFD]/u.test(value)) return null;
    form[key] = value;
  }
  return form;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/signup") return new Response(null, { status: 404 });
    if (request.method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }

    // Only `wrangler dev` gets the local preview flag. Never redirect to a submitted URL.
    const local = env.LOCAL_PREVIEW === "true";
    if (local && !localOrigins.has(url.origin)) return new Response(null, { status: 403 });
    const site = local ? url.origin : "https://nirjan.dev";
    const result = (outcome) => redirect(site, outcome);
    const type = request.headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase();
    if (url.search || request.headers.get("Origin") !== site || type !== "application/x-www-form-urlencoded") {
      return result("invalid");
    }

    // Only the edge limiter needs a client key. Never persist it with the signup.
    const key = request.headers.get("CF-Connecting-IP") || "unknown";
    try {
      const { success } = await env.SIGNUP_LIMIT.limit({ key });
      if (!success) return result("unavailable");
    } catch {
      return result("unavailable");
    }

    const form = await readForm(request);
    if (!form) return result("invalid");
    if (form.website) return result("received");

    const email = form.email?.trim();
    const name = form.name?.trim();
    if (form.consent !== "yes" || !validEmail(email) || name?.length > 80) {
      return result("invalid");
    }

    try {
      const failure = await verifyTurnstile(form["cf-turnstile-response"], env.TURNSTILE_SECRET?.trim(), local);
      if (failure) return result(failure);

      await env.DB.prepare(`
        INSERT INTO newsletter_signups (email, name, consent_version)
        VALUES (?, ?, ?)
        ON CONFLICT(email) DO NOTHING
      `).bind(email.toLowerCase(), name || null, consentVersion).run();
    } catch {
      return result("unavailable");
    }
    return result("received");
  },
};
