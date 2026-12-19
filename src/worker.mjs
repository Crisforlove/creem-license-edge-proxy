// creem-license-edge-proxy (MIT License)
// Zero-dependency Cloudflare Worker proxy for Creem /v1/licenses/{activate,validate,deactivate}.
// Keeps your secret `CREEM_API_KEY` strictly server-side so macOS Swift apps, Electron apps,
// and Chrome MV3 extensions never ship merchant API keys in client binaries.
// Accepts both JSON (`key`) and Lemon Squeezy's `application/x-www-form-urlencoded` (`license_key`).
//
// Need the full production stack (Creem subscriptions state machine, D1 legacy Lemon Squeezy
// key vault, Alipay China pure WebCrypto RSA2 dual-rail, Swift + MV3 clients)?
// -> https://payharbor.alpstar.dev/  |  Migration guide: https://payharbor.alpstar.dev/lemon-squeezy-to-creem

function apiBase(env) {
  if (env.CREEM_API_BASE) return env.CREEM_API_BASE;
  return env.CREEM_MODE === "live"
    ? "https://api.creem.io/v1"
    : "https://test-api.creem.io/v1";
}

function corsHeaders(req, env) {
  const origin = req.headers.get("Origin") || "";
  const allowed = String(env.ALLOWED_ORIGINS || "*")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!origin) return {};
  if (allowed.includes("*") || allowed.includes(origin)) {
    return {
      "Access-Control-Allow-Origin": allowed.includes("*") ? "*" : origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      Vary: "Origin",
    };
  }
  return {};
}

export async function parsePayload(request) {
  const ct = (request.headers.get("Content-Type") || "").toLowerCase();
  if (ct.includes("application/x-www-form-urlencoded")) {
    const params = new URLSearchParams(await request.text());
    return {
      key: (params.get("key") || params.get("license_key") || "").trim(),
      instanceName: (params.get("instance_name") || "").trim(),
      instanceId: (params.get("instance_id") || "").trim(),
    };
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return null;
  return {
    key: String(body.key || body.license_key || "").trim(),
    instanceName: String(body.instance_name || body.instanceName || "").trim(),
    instanceId: String(body.instance_id || body.instanceId || "").trim(),
  };
}

export async function handleRequest(request, env, fetcher = fetch) {
  const url = new URL(request.url);
  const cors = corsHeaders(request, env);

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }

  if (url.pathname === "/health" && request.method === "GET") {
    return Response.json(
      {
        ok: true,
        mode: env.CREEM_MODE === "live" ? "live" : "test",
        configured: Boolean(env.CREEM_API_KEY),
      },
      { headers: cors },
    );
  }

  const match = url.pathname.match(/^\/v1\/licenses\/(activate|validate|deactivate)$/);
  if (!match || request.method !== "POST") {
    return Response.json({ error: "not_found" }, { status: 404, headers: cors });
  }

  if (!env.CREEM_API_KEY) {
    return Response.json({ error: "creem_api_key_not_configured" }, { status: 503, headers: cors });
  }

  const action = match[1];
  const payload = await parsePayload(request);
  if (!payload || !payload.key) {
    return Response.json({ error: "missing_license_key" }, { status: 400, headers: cors });
  }

  const upstreamBody = { key: payload.key };
  if (action === "activate") {
    if (!payload.instanceName) {
      return Response.json({ error: "missing_instance_name" }, { status: 400, headers: cors });
    }
    upstreamBody.instance_name = payload.instanceName;
  } else {
    if (!payload.instanceId) {
      return Response.json({ error: "missing_instance_id" }, { status: 400, headers: cors });
    }
    upstreamBody.instance_id = payload.instanceId;
  }

  const upstream = await fetcher(`${apiBase(env)}/licenses/${action}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": env.CREEM_API_KEY,
    },
    body: JSON.stringify(upstreamBody),
  });

  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    return Response.json(
      {
        valid: false,
        error: data?.message || data?.error || `creem_${upstream.status}`,
      },
      {
        status: upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502,
        headers: cors,
      },
    );
  }

  const instStatus = String(data?.instance?.status || "active").toLowerCase();
  const expired = data?.expires_at ? Date.parse(data.expires_at) <= Date.now() : false;
  const isActive = instStatus === "active" && !expired;

  return Response.json(
    {
      valid: action === "deactivate" ? false : isActive,
      activated: action === "activate" ? isActive : undefined,
      deactivated: action === "deactivate" ? true : undefined,
      status: action === "deactivate" ? "inactive" : instStatus,
      activation: data.activation ?? null,
      activation_limit: data.activation_limit ?? null,
      expires_at: data.expires_at ?? null,
      instance: data.instance ?? null,
    },
    { status: 200, headers: cors },
  );
}

export default {
  fetch(request, env) {
    return handleRequest(request, env);
  },
};
