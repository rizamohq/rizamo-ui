"use server";

import { rizamo, type RizamoProblem, rizamoProblem } from "@/lib/rizamo/client";

// Gets a connect link (GET /v1/connect/{network}): an address on Rizamo that takes the person straight to the
// network's login, with no Rizamo account, and back to `redirectUrl` with the accounts connected. It works once, for
// 30 minutes. Docs: https://docs.rizamo.com/connecting-accounts
//
// Anyone who can open your app can call a server action. Edit `authorize` below to check that the person signed in
// may connect accounts to this profile: on a paid plan each new account is charged to the card on file at once.

/** The networks a connect link offers. LinkedIn connects in Rizamo's web app only, as LinkedIn's terms ask. */
export type ConnectNetwork = "instagram" | "facebook" | "tiktok" | "threads" | "youtube" | "google";

const CONNECT_NETWORKS: readonly ConnectNetwork[] = ["instagram", "facebook", "tiktok", "threads", "youtube", "google"];

export type ConnectLinkInput = {
  network: ConnectNetwork;
  /** The profile (`prof_`) the accounts join. RIZAMO_PROFILE_ID when left out. Not needed with `connectionId`. */
  profileId?: string;
  /** Where the person comes back to: https, or http://localhost while you develop. Without it, a Rizamo page says what was connected. */
  redirectUrl?: string;
  /** To log in again for an account whose login expired (`Account.connectionId`). */
  connectionId?: string;
};

export type ConnectLinkResult = { ok: true; url: string; expiresAt: string } | { ok: false; error: RizamoProblem };

/**
 * Who may ask for a link: return why not, or null to allow. Anyone who can open your app can call a server action, so check
 * your own session here. Until you do, it works only while you develop (`next dev`), never in a deployed app.
 */
async function authorize(input: ConnectLinkInput): Promise<string | null> {
  // For example, with your auth library:
  //   const session = await auth();
  //   if (!session) return "Sign in first.";
  //   if (!(await mayUseProfile(session.user, input.profileId))) return "Not your profile.";
  void input;
  if (process.env.NODE_ENV === "development") return null;
  return "Edit authorize() in lib/rizamo/connect.ts to check who is signed in before they ask for a connect link.";
}

const refused = (message: string): ConnectLinkResult => ({ ok: false, error: { status: 400, code: "invalid_request", message, requestId: null } });

export async function createConnectLink(input: ConnectLinkInput): Promise<ConnectLinkResult> {
  const denied = await authorize(input);
  if (denied) return { ok: false, error: { status: 403, code: "forbidden", message: denied, requestId: null } };
  // The browser sends these: take nothing on trust.
  if (!CONNECT_NETWORKS.includes(input?.network)) return refused(`Pick one of ${CONNECT_NETWORKS.join(", ")}. LinkedIn connects in Rizamo's web app only.`);
  const profileId = input.profileId ?? process.env.RIZAMO_PROFILE_ID;
  if (!input.connectionId && !profileId) return refused("No profile: pass profileId, or set RIZAMO_PROFILE_ID on the server.");
  try {
    const link = await rizamo().connect.link({
      network: input.network,
      profileId: input.connectionId ? undefined : profileId,
      redirectUrl: input.redirectUrl || undefined,
      connectionId: input.connectionId || undefined,
    });
    return { ok: true, url: link.url, expiresAt: link.expiresAt };
  } catch (e) {
    return { ok: false, error: rizamoProblem(e) };
  }
}
