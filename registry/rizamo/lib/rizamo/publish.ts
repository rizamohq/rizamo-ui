"use server";

import type { Rizamo } from "rizamo";
import { rizamo, type RizamoProblem, rizamoProblem } from "@/lib/rizamo/client";

// Creates a post through Rizamo's API (POST /v1/posts), as a draft unless you ask for "scheduled". A draft never
// publishes: it waits in Rizamo until someone schedules or publishes it. Docs: https://docs.rizamo.com/publishing
//
// Every write carries an Idempotency-Key, so a retry never makes a second post: make one key per post the person means
// to make (crypto.randomUUID() when the form opens) and send the same key again when you retry. For 24 hours Rizamo
// answers that key with the first answer.
//
// Anyone who can open your app can call a server action. Edit `authorize` below to check that the person signed in
// may post for this profile.

export type CreatePostInput = {
  /** 1 to 200 printable characters, such as a UUID: the same key for the same post, a new one for another post. */
  idempotencyKey: string;
  /** The profile (`prof_`) the post is for. RIZAMO_PROFILE_ID when left out. */
  profileId?: string;
  text: string;
  /** Where it goes: an account (`acc_`, from GET /v1/accounts) and, optionally, a format. Without one, Rizamo picks it from the files. */
  targets: { accountId: string; format?: Rizamo.PostFormat }[];
  /** Files already in Rizamo (`med_`), in order. */
  mediaIds?: string[];
  /** Public http or https addresses of images or videos: Rizamo downloads each, then the post uses them after `mediaIds`. */
  mediaUrls?: string[];
  /** "draft" (the default) never publishes. "scheduled" needs a future `scheduledAt`. */
  status?: "draft" | "scheduled";
  /** When it goes out, as an ISO date and time, with "scheduled". */
  scheduledAt?: string;
};

export type CreatePostResult =
  | { ok: true; post: { id: string; status: string; scheduledAt: string | null } }
  | { ok: false; error: RizamoProblem };

/**
 * Who may post: return why not, or null to allow. Anyone who can open your app can call a server action, so check
 * your own session here. Until you do, it works only while you develop (`next dev`), never in a deployed app.
 */
async function authorize(input: CreatePostInput): Promise<string | null> {
  // For example, with your auth library:
  //   const session = await auth();
  //   if (!session) return "Sign in first.";
  //   if (!(await mayUseProfile(session.user, input.profileId))) return "Not your profile.";
  void input;
  if (process.env.NODE_ENV === "development") return null;
  return "Edit authorize() in lib/rizamo/publish.ts to check who is signed in before they post.";
}

/** Rizamo takes keys of 1 to 255 printable characters; 200 leaves room for each file's own key. */
const KEY = /^[\x20-\x7e]{1,200}$/;

const refused = (message: string): CreatePostResult => ({ ok: false, error: { status: 400, code: "invalid_request", message, requestId: null } });

const isWebAddress = (value: unknown) => {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
};

export async function createRizamoPost(input: CreatePostInput): Promise<CreatePostResult> {
  const denied = await authorize(input);
  if (denied) return { ok: false, error: { status: 403, code: "forbidden", message: denied, requestId: null } };
  // The browser sends these: take nothing on trust. Rizamo checks the rest (formats, lengths, files) and says what to change.
  if (typeof input?.idempotencyKey !== "string" || !KEY.test(input.idempotencyKey)) return refused("idempotencyKey must be 1 to 200 printable characters, such as a UUID.");
  if (typeof input.text !== "string") return refused("text must be a string.");
  if (!Array.isArray(input.targets) || input.targets.length === 0 || !input.targets.every((t) => typeof t?.accountId === "string")) {
    return refused("targets must list at least one account: { accountId }.");
  }
  const status = input.status ?? "draft";
  if (status !== "draft" && status !== "scheduled") return refused('status must be "draft" or "scheduled".');
  const mediaUrls = input.mediaUrls ?? [];
  if (!Array.isArray(mediaUrls) || !mediaUrls.every(isWebAddress)) return refused("mediaUrls must be http or https addresses.");
  const profileId = input.profileId ?? process.env.RIZAMO_PROFILE_ID;
  if (!profileId) return refused("No profile: pass profileId, or set RIZAMO_PROFILE_ID on the server.");

  try {
    const client = rizamo();
    // Each file is its own write, with its own key made from the post's, so a retry imports none of them twice.
    const imported = await Promise.all(
      mediaUrls.map((url, i) => client.media.create({ url, profileId }, { idempotencyKey: `${input.idempotencyKey}:media:${i}` })),
    );
    const post = await client.posts.create(
      {
        profileId,
        text: input.text,
        targets: input.targets.map((t) => ({ accountId: t.accountId, format: t.format })),
        mediaIds: [...(input.mediaIds ?? []), ...imported.map((m) => m.media.id)],
        status,
        scheduledAt: status === "scheduled" ? input.scheduledAt : undefined,
      },
      { idempotencyKey: input.idempotencyKey },
    );
    return { ok: true, post: { id: post.id, status: post.status, scheduledAt: post.scheduledAt } };
  } catch (e) {
    return { ok: false, error: rizamoProblem(e) };
  }
}
