// Verifies Rizamo's webhook deliveries and types their events. Rizamo signs as Standard Webhooks
// (https://www.standardwebhooks.com) does: three headers on each POST.
//
//   webhook-id         the event's id, the same on every retry
//   webhook-timestamp  when this attempt was sent, in whole seconds since 1970
//   webhook-signature  "v1," and the base64 HMAC-SHA256 of "<webhook-id>.<webhook-timestamp>.<raw body>", keyed with
//                      the bytes of the base64 after "whsec_". After a rotation it carries two, separated by a space.
//
// It runs on Web Crypto alone, so it works in Node.js 20+, the Edge runtime, Cloudflare Workers, Deno and Bun.
// Docs: https://docs.rizamo.com/webhooks

/* ---------- Verifying ---------- */

/** Older or newer than this, a delivery is refused as a replay, as Standard Webhooks' own libraries do. */
export const DEFAULT_TOLERANCE_SECONDS = 5 * 60;

/** Why a delivery was refused. Answer it with 401 and Rizamo tries it again later, up to its retry limit. */
export class WebhookVerificationError extends Error {
  override name = "WebhookVerificationError";
  constructor(
    message: string,
    readonly reason: "missing_headers" | "bad_timestamp" | "too_old" | "too_new" | "no_signature" | "bad_signature" | "bad_body",
  ) {
    super(message);
  }
}

/** The signing secret cannot be read: a setup problem, found before any delivery is checked. */
export class WebhookSecretError extends Error {
  override name = "WebhookSecretError";
}

const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/** A fresh copy on its own buffer, as Web Crypto takes it. (No `Uint8Array<ArrayBuffer>` written out: older TypeScript has no such type.) */
function copyBytes(bytes: ArrayLike<number>) {
  const out = new Uint8Array(bytes.length);
  out.set(bytes);
  return out;
}

/** Strict base64 (no spaces, no URL alphabet, right padding), or null. */
function fromBase64(value: string) {
  if (!value || !BASE64.test(value)) return null;
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * The key a secret stands for: the bytes of the base64 after `whsec_`, as Rizamo shows it once when you make the
 * endpoint or rotate its secret. A secret without the prefix is read as base64 too, as Standard Webhooks' libraries do.
 */
export function secretKey(secret: string) {
  if (typeof secret !== "string" || !secret.trim()) throw new WebhookSecretError("The webhook secret is empty: set RIZAMO_WEBHOOK_SECRET to the whsec_... secret Rizamo showed for the endpoint.");
  const raw = secret.trim().startsWith("whsec_") ? secret.trim().slice("whsec_".length) : secret.trim();
  const key = fromBase64(raw);
  if (!key || key.length === 0) throw new WebhookSecretError("The webhook secret is not whsec_ followed by base64: copy it again from Rizamo (Developers, Webhooks).");
  return key;
}

/** Two byte strings are equal, taking as long whatever they hold: a wrong signature reveals nothing by its timing. */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

const encoder = new TextEncoder();

function toBytes(payload: string | ArrayBuffer | Uint8Array): Uint8Array {
  if (typeof payload === "string") return encoder.encode(payload);
  return payload instanceof Uint8Array ? payload : new Uint8Array(payload);
}

/** A header from a Headers object or a plain record, whatever its case. */
function header(headers: Headers | Record<string, string | string[] | undefined>, name: string): string | null {
  if (typeof (headers as Headers).get === "function") return (headers as Headers).get(name);
  const found = Object.entries(headers).find(([key]) => key.toLowerCase() === name);
  const value = found?.[1];
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

export type VerifyOptions = {
  /** Seconds a delivery's timestamp may be from now, either way. 300 when left out. */
  toleranceSeconds?: number;
  /** Now, in milliseconds since 1970: for tests. */
  now?: number;
};

/** What a verified delivery says about itself. */
export type Delivery = { id: string; timestamp: number };

/**
 * Checks a delivery against the endpoint's secret and gives back its id and timestamp, or throws
 * `WebhookVerificationError`. `payload` must be the raw body as it arrived: parsing it and writing it out again
 * changes its bytes. Read it with `await request.text()` (or `arrayBuffer()`) before anything else touches it.
 */
export async function verifyWebhook(
  secret: string | Uint8Array,
  headers: Headers | Record<string, string | string[] | undefined>,
  payload: string | ArrayBuffer | Uint8Array,
  options: VerifyOptions = {},
): Promise<Delivery> {
  const key = typeof secret === "string" ? secretKey(secret) : copyBytes(secret);
  const id = header(headers, "webhook-id");
  const sentAt = header(headers, "webhook-timestamp");
  const signatures = header(headers, "webhook-signature");
  if (!id || !sentAt || !signatures) throw new WebhookVerificationError("A webhook-id, webhook-timestamp or webhook-signature header is missing.", "missing_headers");

  // Whole seconds, digits only: "12abc", "1e9" or " 12" are not a timestamp.
  if (!/^\d{1,15}$/.test(sentAt)) throw new WebhookVerificationError("webhook-timestamp is not a whole number of seconds.", "bad_timestamp");
  const timestamp = Number(sentAt);
  const tolerance = options.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
  const now = Math.floor((options.now ?? Date.now()) / 1000);
  if (timestamp < now - tolerance) throw new WebhookVerificationError("The delivery is too old: refused as a replay.", "too_old");
  if (timestamp > now + tolerance) throw new WebhookVerificationError("The delivery's timestamp is in the future.", "too_new");

  // What was signed: the id, the timestamp as sent, and the body's own bytes, joined by dots.
  const prefix = encoder.encode(`${id}.${sentAt}.`);
  const body = toBytes(payload);
  const signed = new Uint8Array(prefix.length + body.length);
  signed.set(prefix, 0);
  signed.set(body, prefix.length);

  const hmac = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = new Uint8Array(await crypto.subtle.sign("HMAC", hmac, signed));

  // "v1,<base64>" entries separated by spaces; other versions (such as v1a, asymmetric) are not Rizamo's and are skipped.
  let checked = 0;
  let matched = false;
  for (const entry of signatures.split(" ")) {
    const comma = entry.indexOf(",");
    if (comma < 0 || entry.slice(0, comma) !== "v1") continue;
    const given = fromBase64(entry.slice(comma + 1));
    if (!given) continue;
    checked++;
    // Every signature is compared, even after a match, so the time taken does not say which one matched.
    if (timingSafeEqual(given, expected)) matched = true;
  }
  if (checked === 0) throw new WebhookVerificationError("webhook-signature has no v1 signature.", "no_signature");
  if (!matched) throw new WebhookVerificationError("No signature matches: the secret is wrong, or the body changed on the way.", "bad_signature");
  return { id, timestamp };
}

/* ---------- Events ---------- */
// What each event's `data` holds, from Rizamo's API reference (GET /v1/events). Fields Rizamo adds later arrive too.

export type RizamoNetwork = "instagram" | "facebook" | "tiktok" | "threads" | "linkedin" | "youtube" | "google" | "pinterest" | "x";

/** Who made the change: a person, an API key, an agent or a comment automation. Null when Rizamo did it on its own. */
export type RizamoActor =
  | { type: "user"; userId: string; name: string; initials: string }
  | { type: "api_key"; keyId: string; name: string }
  | { type: "agent"; agent: string | null; name: string; agentId?: string; onBehalfOf?: { userId: string; name: string } }
  | { type: "automation"; automationId: string; name: string };

type Open = { [key: string]: unknown };

/** A post's target as events name it: the account, its network and the format. */
export type TargetRef = { accountId: string; network: RizamoNetwork; format: string };

type PostData = {
  "post.created": { status: string; scheduledAt: string | null; targets: TargetRef[] };
  "post.updated": { changed: string[]; scheduledAt?: string | null; queued?: boolean; fields?: Record<string, unknown>; accountRemoved?: { accountId: string; network: RizamoNetwork }; status?: string; previous?: string };
  "post.scheduled": { scheduledAt: string; queued?: boolean; now?: boolean };
  "post.unscheduled": { status: string };
  "post.deleted": { stillLive: TargetRef[]; accountRemoved?: { accountId: string; network: RizamoNetwork } };
  "post.restored": { status: string };
  "post.published": { status: string; published: (TargetRef & { url: string | null })[]; failed: (TargetRef & { status?: "failed" | "unknown"; error?: string })[] };
  "post.failed": { status: string; published: (TargetRef & { url: string | null })[]; failed: (TargetRef & { status?: "failed" | "unknown"; error?: string })[] };
  "post.target.published": TargetRef & { url: string | null; networkPostId: string | null; part?: number; of?: number };
  "post.target.failed": TargetRef & { status: "failed" | "unknown"; error: string | null; part?: number; of?: number };
  "post.target.updated": TargetRef;
  "post.target.deleted": TargetRef;
};

/** A person as the inbox names them. LinkedIn gives no handle, so a LinkedIn one is empty. */
export type InboxPerson = { name: string; handle: string };

type InboxData = {
  "comment.received": { threadId: string; messageId: string; kind: "comment"; network: RizamoNetwork; accountId: string; networkPostId: string | null; postId: string | null; author: InboxPerson; text: string; reply: boolean; hidden: boolean };
  "message.received": { threadId: string; messageId: string; kind: "dm"; network: RizamoNetwork; accountId: string; author: InboxPerson; text: string };
  "message.sent": { threadId: string; messageId: string; kind: "comment" | "dm" | "review"; network: RizamoNetwork; accountId: string; to: InboxPerson | null; text: string };
  "review.received": { threadId: string; messageId: string; network: "google"; accountId: string; author: { name: string }; rating: number | null; text: string };
  "review.updated": { threadId: string; messageId: string; network: "google"; accountId: string; changed: ("text" | "rating" | "reply")[]; rating: number | null; text: string; replyState?: "approved" | "rejected"; replyIssue?: string | null };
};

type AutomationData = {
  "comment_automation.sent": { automationId: string; runId: string; accountId: string; network: RizamoNetwork; threadId: string; conversationId: string | null; commenter: InboxPerson; comment: string; followGate?: { followed: boolean } };
  "comment_automation.failed": { automationId: string; runId: string; accountId: string; network: RizamoNetwork; threadId: string; conversationId: string | null; commenter: InboxPerson; comment: string; reason: "refused" | "unclear"; error: string | null };
  "comment_automation.paused": { automationId: string; name: string; accountId: string; network: RizamoNetwork; pausedReason: string | null };
};

type AccountData = {
  "account.connected": { network: RizamoNetwork; handle: string; reconnected?: boolean; healed?: boolean };
  "account.disconnected": { network: RizamoNetwork; handle: string; reason: "needs_login" | "facebook_action_needed" | "permission_missing" | "account_gone" };
  "account.updated": { network: RizamoNetwork; handle: string; profileId: string };
  "account.removed": { network: RizamoNetwork; handle?: string; reason?: "removed_by_team" | "data_deletion"; posts?: unknown; dataDeletion?: unknown };
};

type EventData = PostData & InboxData & AutomationData & AccountData;

/** Every event type Rizamo sends today. */
export type RizamoEventType = keyof EventData;

type ResourceOf<T extends RizamoEventType> = T extends `post.${string}`
  ? "post"
  : T extends `account.${string}`
    ? "account"
    : T extends `comment_automation.${string}`
      ? "comment_automation"
      : "thread";

/** One event, as `GET /v1/events` gives it and as each delivery's body holds it. Narrow it by `type`. */
export type RizamoEvent = {
  [T in RizamoEventType]: {
    id: string;
    type: T;
    at: string;
    actor: RizamoActor | null;
    summary: string;
    resource: { type: ResourceOf<T>; id: string };
    data: EventData[T] & Open;
  };
}[RizamoEventType];

/** What `POST /v1/webhooks/{id}/test` sends: never a change of your team's. */
export type RizamoTestEvent = {
  id: string;
  type: "webhook.test";
  at: string;
  actor: RizamoActor | null;
  summary: string;
  resource: { type: "webhook_endpoint"; id: string };
  data: Open;
};

/** An event of a type this file does not know yet: Rizamo adds types within v1. */
export type RizamoUnknownEvent = { id: string; type: string; at: string; actor: RizamoActor | null; summary: string; resource: { type: string; id: string }; data: Open };

const KNOWN: ReadonlySet<string> = new Set<RizamoEventType>([
  "post.created",
  "post.updated",
  "post.scheduled",
  "post.unscheduled",
  "post.deleted",
  "post.restored",
  "post.published",
  "post.failed",
  "post.target.published",
  "post.target.failed",
  "post.target.updated",
  "post.target.deleted",
  "comment.received",
  "message.received",
  "message.sent",
  "review.received",
  "review.updated",
  "comment_automation.sent",
  "comment_automation.failed",
  "comment_automation.paused",
  "account.connected",
  "account.disconnected",
  "account.updated",
  "account.removed",
]);

export const isKnownEvent = (event: { type: string }): event is RizamoEvent => KNOWN.has(event.type);

/* ---------- Handling ---------- */

export type WebhookContext = {
  /** The delivery's `webhook-id`, the event's id: the same on every retry, so a delivery that comes twice can be skipped. */
  webhookId: string;
  /** When this attempt was sent, in seconds since 1970. */
  timestamp: number;
  request: Request;
};

export type WebhookHandlerOptions = {
  /** The endpoint's signing secret, `whsec_...`. After a rotation, the new one: deliveries carry both signatures for 24 hours. */
  secret: string;
  /** Each verified event. Throw to have Rizamo try it again later. Answer within 15 seconds: do slow work after answering. */
  onEvent: (event: RizamoEvent, context: WebhookContext) => void | Promise<void>;
  /** The test delivery from Rizamo (Developers, Webhooks, Send test). Acknowledged when left out. */
  onTest?: (event: RizamoTestEvent, context: WebhookContext) => void | Promise<void>;
  /** An event type added after this file was written. Acknowledged when left out, so Rizamo does not retry it. */
  onUnknownEvent?: (event: RizamoUnknownEvent, context: WebhookContext) => void | Promise<void>;
  toleranceSeconds?: number;
};

const answer = (status: number, message?: string) =>
  message ? new Response(JSON.stringify({ error: message }), { status, headers: { "content-type": "application/json" } }) : new Response(null, { status });

/**
 * A route handler for Rizamo's webhooks: `export const POST = rizamoWebhookHandler({ secret, onEvent })`. It reads
 * the raw body, verifies it, parses it and hands the event on. It answers 204 when done, 401 for a delivery that does
 * not verify, 400 for a body that is not an event, and 500 when your code throws or the secret is not set, so Rizamo
 * tries again. Never 410: Rizamo disables an endpoint that answers 410 Gone.
 */
export function rizamoWebhookHandler(options: WebhookHandlerOptions): (request: Request) => Promise<Response> {
  // The secret is read on the first delivery, not when the module loads, so a build without it still builds.
  let key: ReturnType<typeof secretKey> | undefined;
  return async (request: Request) => {
    try {
      key ??= secretKey(options.secret);
    } catch (e) {
      // A setup problem: 500, so Rizamo keeps the delivery and tries again once the secret is fixed.
      console.error("Rizamo webhook:", e instanceof Error ? e.message : e);
      return answer(500, "The webhook secret is not set up on this server.");
    }
    const body = new Uint8Array(await request.arrayBuffer());
    let delivery: Delivery;
    try {
      delivery = await verifyWebhook(key, request.headers, body, { toleranceSeconds: options.toleranceSeconds });
    } catch (e) {
      if (e instanceof WebhookVerificationError) return answer(401, e.message);
      throw e;
    }
    let event: RizamoEvent | RizamoTestEvent | RizamoUnknownEvent;
    try {
      event = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
      if (!event || typeof event !== "object" || typeof event.type !== "string" || typeof event.id !== "string") throw new Error("not an event");
    } catch {
      return answer(400, "The body is not a Rizamo event.");
    }
    const context: WebhookContext = { webhookId: delivery.id, timestamp: delivery.timestamp, request };
    try {
      if (event.type === "webhook.test") await options.onTest?.(event as RizamoTestEvent, context);
      else if (isKnownEvent(event)) await options.onEvent(event, context);
      else await options.onUnknownEvent?.(event as RizamoUnknownEvent, context);
    } catch (e) {
      console.error("Rizamo webhook: the handler failed, Rizamo will try again", e);
      return answer(500, "The handler failed.");
    }
    return answer(204);
  };
}
