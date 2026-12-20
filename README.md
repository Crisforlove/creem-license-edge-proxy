# creem-license-edge-proxy

Zero-dependency **Cloudflare Worker** proxy for **Creem License Keys** (`/v1/licenses/activate`, `/validate`, `/deactivate`) with drop-in **Lemon Squeezy `application/x-www-form-urlencoded` compatibility**.

## Do you need this?

**Probably not.** Creem has client endpoints, `/v1/client/licenses/*`, that take the license key alone, so a desktop app or browser extension can call Creem directly. Turn on **Let apps check keys without an API key** for the product ([Creem docs](https://docs.creem.io/features/addons/licenses)). An earlier version of this README said a proxy was required. That was wrong.

Use this Worker if you want your own server in the path, for example to add rate limits, logging or extra checks. It calls Creem's server endpoints, `/v1/licenses/*`, which need your secret `x-api-key`. **Never embed `CREEM_API_KEY` in a desktop binary or browser extension.**

This ~140-line Cloudflare Worker sits in front of Creem's License API:
- Keeps `CREEM_API_KEY` strictly in Cloudflare Secrets.
- Explicitly switches `test-api.creem.io` vs `api.creem.io` via `CREEM_MODE` (defaults safely to `"test"`).
- Accepts **both** JSON (`{ key, instance_name, instance_id }`) and Lemon Squeezy's `application/x-www-form-urlencoded` (`license_key`, `instance_name`, `instance_id`), so existing clients can keep their request format. Responses are Creem's, not Lemon Squeezy's: update any code that parses Lemon Squeezy fields, and activate each device once more, because old `instance_id` values do not carry over.
- Zero `npm` runtime dependencies.

> 📖 **Full Lemon Squeezy → Creem Migration Guide** (webhook event mapping, signature diff, Bot Fight Mode traps):  
> **https://payharbor.alpstar.dev/lemon-squeezy-to-creem**

---

## Quick Start

```bash
# 1. Run built-in tests (Node 22+, zero npm install)
npm test

# 2. Configure Worker
cp wrangler.example.jsonc wrangler.jsonc
npx wrangler secret put CREEM_API_KEY

# 3. Deploy
npx wrangler deploy
```

Switch `"CREEM_MODE": "live"` in `wrangler.jsonc` when moving to production.

---

## Routes

- `GET /health` — Check `mode` (`test` | `live`) and whether `CREEM_API_KEY` is configured
- `POST /v1/licenses/activate` — `{ key | license_key, instance_name }` → `{ valid, activated, instance: { id, ... } }`
- `POST /v1/licenses/validate` — `{ key | license_key, instance_id }` → `{ valid, status, expires_at, instance }`
- `POST /v1/licenses/deactivate` — `{ key | license_key, instance_id }` → `{ deactivated: true }`

---

## Need Subscriptions, Legacy LS Key Migration, or China Alipay Too?

This open-source repo covers the stateless Creem license proxy. If you also need the full production Cloudflare Workers + D1 billing stack:

| Feature | `creem-license-edge-proxy` (MIT) | [PayHarbor Pro Kit](https://payharbor.alpstar.dev/) ($39 one-time) |
| :--- | :---: | :---: |
| Server-side `x-api-key` Creem license proxy | ✅ | ✅ |
| Lemon Squeezy `form-urlencoded` compatibility | ✅ | ✅ |
| **D1 Legacy Lemon Squeezy key vault & device seat tracker** (existing keys keep working after Mar 31, 2027) | — | ✅ |
| **All 10 Creem Subscription Lifecycle Webhooks** (idempotent + stale-event `created_at` guard) | — | ✅ |
| **China Alipay RSA2 rail** (pure WebCrypto PKCS#1→PKCS#8, zero `alipay-sdk`, `ALIPAY:<trade_no>` unlock) | — | ✅ |
| **macOS Swift `actor` + Chrome MV3 clients** (7-day offline grace) | — | ✅ |
| **403-gated R2 file delivery, order recovery & `<4 KB` WeChat-safe widget** | — | ✅ |

→ **Explore PayHarbor Pro ($39 / ¥199 one-time, unlimited projects):** https://payharbor.alpstar.dev/
