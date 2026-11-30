import { createHmac, randomBytes } from "node:crypto";
import { Webhook } from "standardwebhooks";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_TOLERANCE_SECONDS,
  type RizamoEvent,
  rizamoWebhookHandler,
  secretKey,
  timingSafeEqual,
  verifyWebhook,
  type WebhookContext,
  WebhookSecretError,
  WebhookVerificationError,
} from "../registry/rizamo/lib/rizamo/webhooks";

// Signs as Rizamo does (packages/integrations outbound-webhooks.ts in Rizamo): `v1,` and the base64 HMAC-SHA256 of
// `<id>.<timestamp>.<body>`, keyed with the bytes of the base64 after `whsec_`. Written with node:crypto, apart from
// the code under test, so the two are checked against each other.

const SECRET = `whsec_${randomBytes(32).toString("base64")}`;
const OTHER = `whsec_${randomBytes(32).toString("base64")}`;
const NOW = Date.UTC(2026, 10, 30, 12, 0, 0);
const NOW_S = Math.floor(NOW / 1000);
const ID = "ev_01jbx3k9q8f7t2r5m4n6p8s0vw";

const event: RizamoEvent = {
  id: ID,
  type: "post.published",
  at: "2026-11-30T12:00:00.000Z",
  actor: null,
  summary: '"Autumn menu" published on Instagram',
  resource: { type: "post", id: "post_01jbx3k9q8f7t2r5m4n6p8s0vx" },
  data: { status: "published", published: [{ accountId: "acc_1", network: "instagram", format: "feed", url: "https://www.instagram.com/p/x" }], failed: [] },
};
const BODY = JSON.stringify(event);

function sign(secret: string, id: string, timestamp: number | string, body: string | Buffer) {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  return `v1,${createHmac("sha256", key).update(`${id}.${timestamp}.`).update(body).digest("base64")}`;
}

function headers(overrides: Record<string, string | undefined> = {}, secret = SECRET, body: string | Buffer = BODY, timestamp: number | string = NOW_S) {
  const all: Record<string, string | undefined> = {
    "webhook-id": ID,
    "webhook-timestamp": String(timestamp),
    "webhook-signature": sign(secret, ID, timestamp, body),
    ...overrides,
  };
  return new Headers(Object.entries(all).filter((e): e is [string, string] => e[1] !== undefined));
}

async function refusal(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(WebhookVerificationError);
  return (error as WebhookVerificationError).reason;
}

describe("verifyWebhook", () => {
  it("accepts a delivery signed with the secret", async () => {
    await expect(verifyWebhook(SECRET, headers(), BODY, { now: NOW })).resolves.toEqual({ id: ID, timestamp: NOW_S });
  });

  it("accepts the body as bytes, and a plain header record in any case", async () => {
    const h = Object.fromEntries([...headers().entries()].map(([k, v]) => [k.toUpperCase(), v]));
    await expect(verifyWebhook(SECRET, h, new TextEncoder().encode(BODY), { now: NOW })).resolves.toMatchObject({ id: ID });
    await expect(verifyWebhook(SECRET, h, new TextEncoder().encode(BODY).buffer, { now: NOW })).resolves.toMatchObject({ id: ID });
  });

  it("refuses another secret", async () => {
    expect(await refusal(verifyWebhook(OTHER, headers(), BODY, { now: NOW }))).toBe("bad_signature");
  });

  it("refuses a body changed by one byte, or parsed and written out again", async () => {
    expect(await refusal(verifyWebhook(SECRET, headers(), BODY.replace("Autumn", "autumn"), { now: NOW }))).toBe("bad_signature");
    const spaced = JSON.stringify(JSON.parse(BODY), null, 2);
    expect(await refusal(verifyWebhook(SECRET, headers(), spaced, { now: NOW }))).toBe("bad_signature");
  });

  it("refuses another id or timestamp than the ones signed", async () => {
    expect(await refusal(verifyWebhook(SECRET, headers({ "webhook-id": "ev_other" }), BODY, { now: NOW }))).toBe("bad_signature");
    const h = headers();
    h.set("webhook-timestamp", String(NOW_S + 1));
    expect(await refusal(verifyWebhook(SECRET, h, BODY, { now: NOW }))).toBe("bad_signature");
  });

  it("checks the body's own bytes, a byte order mark included", async () => {
    const bytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(BODY)]);
    const h = headers({}, SECRET, bytes);
    await expect(verifyWebhook(SECRET, h, new Uint8Array(bytes), { now: NOW })).resolves.toMatchObject({ id: ID });
    // Decoded as text, the mark is gone, and so is the match.
    expect(await refusal(verifyWebhook(SECRET, h, new TextDecoder().decode(bytes), { now: NOW }))).toBe("bad_signature");
  });

  it("checks text beyond ASCII as UTF-8", async () => {
    const body = JSON.stringify({ ...event, summary: '"Café ☕ 😀" published on Instagram' });
    await expect(verifyWebhook(SECRET, headers({}, SECRET, body), body, { now: NOW })).resolves.toMatchObject({ id: ID });
  });

  it("takes a delivery up to five minutes either side of now, and refuses one beyond", async () => {
    expect(DEFAULT_TOLERANCE_SECONDS).toBe(300);
    for (const offset of [-300, -1, 0, 1, 300]) {
      const t = NOW_S + offset;
      await expect(verifyWebhook(SECRET, headers({}, SECRET, BODY, t), BODY, { now: NOW })).resolves.toMatchObject({ timestamp: t });
    }
    expect(await refusal(verifyWebhook(SECRET, headers({}, SECRET, BODY, NOW_S - 301), BODY, { now: NOW }))).toBe("too_old");
    expect(await refusal(verifyWebhook(SECRET, headers({}, SECRET, BODY, NOW_S + 301), BODY, { now: NOW }))).toBe("too_new");
  });

  it("takes another tolerance", async () => {
    const old = headers({}, SECRET, BODY, NOW_S - 600);
    await expect(verifyWebhook(SECRET, old, BODY, { now: NOW, toleranceSeconds: 900 })).resolves.toMatchObject({ id: ID });
    expect(await refusal(verifyWebhook(SECRET, headers({}, SECRET, BODY, NOW_S - 61), BODY, { now: NOW, toleranceSeconds: 60 }))).toBe("too_old");
  });

  it("refuses a timestamp that is not whole seconds, even when signed", async () => {
    // A plain record, since Headers would trim the spaces.
    for (const t of ["12abc", "1.7e9", ` ${NOW_S}`, `${NOW_S} `, `${NOW_S}.5`, "-1", "+1", "0x1", "１２３"]) {
      const record = { "webhook-id": ID, "webhook-timestamp": t, "webhook-signature": sign(SECRET, ID, t, BODY) };
      expect(await refusal(verifyWebhook(SECRET, record, BODY, { now: NOW }))).toBe("bad_timestamp");
    }
    expect(await refusal(verifyWebhook(SECRET, headers({ "webhook-timestamp": "" }), BODY, { now: NOW }))).toBe("missing_headers");
  });

  it("refuses a delivery without one of the three headers", async () => {
    for (const name of ["webhook-id", "webhook-timestamp", "webhook-signature"]) {
      expect(await refusal(verifyWebhook(SECRET, headers({ [name]: undefined }), BODY, { now: NOW }))).toBe("missing_headers");
    }
  });

  it("takes either signature after a rotation, in either order", async () => {
    const both = `${sign(OTHER, ID, NOW_S, BODY)} ${sign(SECRET, ID, NOW_S, BODY)}`;
    await expect(verifyWebhook(SECRET, headers({ "webhook-signature": both }), BODY, { now: NOW })).resolves.toMatchObject({ id: ID });
    await expect(verifyWebhook(OTHER, headers({ "webhook-signature": both }), BODY, { now: NOW })).resolves.toMatchObject({ id: ID });
  });

  it("skips other versions and malformed entries, and refuses when no v1 signature is left", async () => {
    const good = sign(SECRET, ID, NOW_S, BODY);
    const value = good.slice(3);
    await expect(verifyWebhook(SECRET, headers({ "webhook-signature": `v1a,${value} garbage v1,%%% ${good}` }), BODY, { now: NOW })).resolves.toMatchObject({ id: ID });
    expect(await refusal(verifyWebhook(SECRET, headers({ "webhook-signature": `v1a,${value}` }), BODY, { now: NOW }))).toBe("no_signature");
    expect(await refusal(verifyWebhook(SECRET, headers({ "webhook-signature": `v2,${value}` }), BODY, { now: NOW }))).toBe("no_signature");
    expect(await refusal(verifyWebhook(SECRET, headers({ "webhook-signature": value }), BODY, { now: NOW }))).toBe("no_signature");
    expect(await refusal(verifyWebhook(SECRET, headers({ "webhook-signature": "v1," }), BODY, { now: NOW }))).toBe("no_signature");
  });

  it("refuses a truncated, padded or re-encoded signature", async () => {
    const good = sign(SECRET, ID, NOW_S, BODY);
    const raw = Buffer.from(good.slice(3), "base64");
    for (const bad of [raw.subarray(0, 31), Buffer.concat([raw, Buffer.from([0])]), Buffer.alloc(32)]) {
      expect(await refusal(verifyWebhook(SECRET, headers({ "webhook-signature": `v1,${bad.toString("base64")}` }), BODY, { now: NOW }))).toBe("bad_signature");
    }
  });

  it("refuses base64 in the URL-safe alphabet or without its padding", async () => {
    // Bytes whose base64 has + and / and padding: 0xfb 0xff 0xbf is "+/+/" and 0xfb is "+w==".
    const key = new Uint8Array(32).fill(7);
    const secret = `whsec_${Buffer.from(key).toString("base64")}`;
    const good = sign(secret, ID, NOW_S, BODY).slice(3);
    for (const bad of [good.replaceAll("+", "-").replaceAll("/", "_"), good.replace(/=+$/, "")].filter((b) => b !== good)) {
      expect(await refusal(verifyWebhook(secret, headers({ "webhook-signature": `v1,${bad}` }, secret), BODY, { now: NOW }))).toBe("no_signature");
    }
    expect(() => secretKey("whsec_-_-_")).toThrow(WebhookSecretError);
    expect(() => secretKey("whsec_+w")).toThrow(WebhookSecretError);
  });

  it("reads a secret with or without whsec_, and refuses one that is not base64", async () => {
    const bare = SECRET.slice("whsec_".length);
    await expect(verifyWebhook(bare, headers(), BODY, { now: NOW })).resolves.toMatchObject({ id: ID });
    await expect(verifyWebhook(` ${SECRET}\n`, headers(), BODY, { now: NOW })).resolves.toMatchObject({ id: ID });
    for (const bad of ["", "   ", "whsec_", "whsec_not base64!", "whsec_abc", "sk_live_123"]) {
      expect(() => secretKey(bad)).toThrow(WebhookSecretError);
    }
    await expect(verifyWebhook("whsec_###", headers(), BODY, { now: NOW })).rejects.toBeInstanceOf(WebhookSecretError);
  });

  it("matches Standard Webhooks' own library both ways", async () => {
    const theirs = new Webhook(SECRET);
    const at = new Date(NOW);
    const signature = theirs.sign(ID, at, BODY);
    expect(signature).toBe(sign(SECRET, ID, NOW_S, BODY));
    await expect(verifyWebhook(SECRET, headers({ "webhook-signature": signature }), BODY, { now: NOW })).resolves.toMatchObject({ id: ID });
    vi.useFakeTimers({ now: NOW });
    try {
      expect(theirs.verify(BODY, Object.fromEntries(headers().entries()))).toEqual(event);
    } finally {
      vi.useRealTimers();
    }
  });

  it("matches the example in Rizamo's docs (packages/contract examples)", async () => {
    // The docs' example secret, with a delivery signed by Rizamo's own signer's rule.
    const docs = "whsec_ZXhhbXBsZS1zZWNyZXQtZm9yLWRvY3MtMDAwMQ==";
    expect(new TextDecoder().decode(secretKey(docs))).toBe("example-secret-for-docs-0001");
    await expect(verifyWebhook(docs, headers({}, docs), BODY, { now: NOW })).resolves.toMatchObject({ id: ID });
  });
});

describe("timingSafeEqual", () => {
  it("is true only for the same bytes", () => {
    const a = new Uint8Array([1, 2, 3]);
    expect(timingSafeEqual(a, new Uint8Array([1, 2, 3]))).toBe(true);
    expect(timingSafeEqual(a, new Uint8Array([1, 2, 4]))).toBe(false);
    expect(timingSafeEqual(a, new Uint8Array([1, 2]))).toBe(false);
    expect(timingSafeEqual(new Uint8Array(), new Uint8Array())).toBe(true);
  });
});

const post = (body: string | Buffer, h: Headers) =>
  new Request("https://example.com/api/rizamo/webhooks", { method: "POST", body: typeof body === "string" ? body : new Uint8Array(body), headers: h });

type OnEvent = (event: RizamoEvent, context: WebhookContext) => void;

describe("rizamoWebhookHandler", () => {
  it("hands a verified event to onEvent with its delivery id, and answers 204", async () => {
    vi.useFakeTimers({ now: NOW });
    try {
      const onEvent = vi.fn<OnEvent>();
      const handler = rizamoWebhookHandler({ secret: SECRET, onEvent });
      const response = await handler(post(BODY, headers()));
      expect(response.status).toBe(204);
      expect(onEvent).toHaveBeenCalledTimes(1);
      expect(onEvent.mock.calls[0]![0]).toEqual(event);
      expect(onEvent.mock.calls[0]![1]).toMatchObject({ webhookId: ID, timestamp: NOW_S });
    } finally {
      vi.useRealTimers();
    }
  });

  it("answers 401 to a delivery that does not verify, without calling onEvent", async () => {
    vi.useFakeTimers({ now: NOW });
    try {
      const onEvent = vi.fn<OnEvent>();
      const handler = rizamoWebhookHandler({ secret: SECRET, onEvent });
      expect((await handler(post(BODY, headers({}, OTHER)))).status).toBe(401);
      expect((await handler(post(BODY, headers({}, SECRET, BODY, NOW_S - 3600)))).status).toBe(401);
      expect((await handler(post(BODY, new Headers()))).status).toBe(401);
      expect(onEvent).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("answers 400 to a signed body that is not an event, and 500 when onEvent throws", async () => {
    vi.useFakeTimers({ now: NOW });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const handler = rizamoWebhookHandler({
        secret: SECRET,
        onEvent: () => {
          throw new Error("database down");
        },
      });
      for (const body of ["not json", "[]", '{"id":1}', Buffer.from([0xff, 0xfe])]) {
        expect((await handler(post(body, headers({}, SECRET, body)))).status).toBe(400);
      }
      expect((await handler(post(BODY, headers()))).status).toBe(500);
    } finally {
      quiet.mockRestore();
      vi.useRealTimers();
    }
  });

  it("sends the test delivery to onTest and new types to onUnknownEvent, and acknowledges both without them", async () => {
    vi.useFakeTimers({ now: NOW });
    try {
      const test = JSON.stringify({ id: "whd_1", type: "webhook.test", at: event.at, actor: null, summary: "A test from Rizamo: nothing changed", resource: { type: "webhook_endpoint", id: "whe_1" }, data: {} });
      const later = JSON.stringify({ ...event, type: "post.something_new" });
      const onEvent = vi.fn<OnEvent>();
      const onTest = vi.fn<() => void>();
      const onUnknownEvent = vi.fn<() => void>();
      const handler = rizamoWebhookHandler({ secret: SECRET, onEvent, onTest, onUnknownEvent });
      expect((await handler(post(test, headers({}, SECRET, test)))).status).toBe(204);
      expect((await handler(post(later, headers({}, SECRET, later)))).status).toBe(204);
      expect(onTest).toHaveBeenCalledTimes(1);
      expect(onUnknownEvent).toHaveBeenCalledTimes(1);
      expect(onEvent).not.toHaveBeenCalled();
      const bare = rizamoWebhookHandler({ secret: SECRET, onEvent });
      expect((await bare(post(test, headers({}, SECRET, test)))).status).toBe(204);
      expect((await bare(post(later, headers({}, SECRET, later)))).status).toBe(204);
      expect(onEvent).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("builds without a secret, and answers 500 until one is set", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const handler = rizamoWebhookHandler({ secret: "", onEvent: vi.fn<OnEvent>() });
      expect((await handler(post(BODY, headers()))).status).toBe(500);
    } finally {
      quiet.mockRestore();
    }
  });

  it("never answers 410, which would disable the endpoint", async () => {
    vi.useFakeTimers({ now: NOW });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const handler = rizamoWebhookHandler({ secret: SECRET, onEvent: () => Promise.reject(new Error("x")) });
      const statuses = await Promise.all([
        handler(post(BODY, headers())),
        handler(post(BODY, headers({}, OTHER))),
        handler(post("{", headers({}, SECRET, "{"))),
      ]).then((rs) => rs.map((r) => r.status));
      expect(statuses).not.toContain(410);
    } finally {
      quiet.mockRestore();
      vi.useRealTimers();
    }
  });
});
