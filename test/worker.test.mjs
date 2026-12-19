import { test } from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "../src/worker.mjs";

test("proxies Lemon Squeezy form-urlencoded activate payload to Creem with server-side x-api-key", async () => {
  let seen = null;
  const mockFetch = async (url, init) => {
    seen = { url, headers: init.headers, body: JSON.parse(init.body) };
    return Response.json({
      id: "lic_1",
      activation: 1,
      activation_limit: 3,
      expires_at: null,
      instance: { id: "inst_abc", name: "MacBook Pro", status: "active" },
    });
  };

  const req = new Request("https://license.example.com/v1/licenses/activate", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "license_key=CREEM-KEY-123&instance_name=MacBook+Pro",
  });

  const res = await handleRequest(
    req,
    { CREEM_MODE: "live", CREEM_API_KEY: "creem_live_secret" },
    mockFetch,
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.valid, true);
  assert.equal(data.activated, true);
  assert.equal(data.instance.id, "inst_abc");
  assert.equal(seen.url, "https://api.creem.io/v1/licenses/activate");
  assert.equal(seen.headers["x-api-key"], "creem_live_secret");
  assert.deepEqual(seen.body, { key: "CREEM-KEY-123", instance_name: "MacBook Pro" });
});

test("defaults safely to test-api.creem.io unless CREEM_MODE === 'live'", async () => {
  let seenUrl = null;
  const mockFetch = async (url) => {
    seenUrl = url;
    return Response.json({ instance: { id: "inst_1", status: "active" } });
  };

  const req = new Request("https://license.example.com/v1/licenses/validate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key: "TEST-KEY", instance_id: "inst_1" }),
  });

  const res = await handleRequest(req, { CREEM_API_KEY: "creem_test_key" }, mockFetch);
  assert.equal(res.status, 200);
  assert.equal(seenUrl, "https://test-api.creem.io/v1/licenses/validate");
});

test("rejects missing instance_id on validate/deactivate and missing key", async () => {
  const env = { CREEM_API_KEY: "k" };
  let res = await handleRequest(
    new Request("https://license.example.com/v1/licenses/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: "K1" }),
    }),
    env,
  );
  assert.equal(res.status, 400);

  res = await handleRequest(
    new Request("https://license.example.com/v1/licenses/activate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ instance_name: "Mac" }),
    }),
    env,
  );
  assert.equal(res.status, 400);
});
