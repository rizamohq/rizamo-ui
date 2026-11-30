import "server-only";

import { RizamoClient, RizamoEnvironment, RizamoError } from "rizamo";

// Rizamo's API client, for server code only: it holds your API key, which must never reach a browser.
// Make a key in Rizamo (Developers, API keys) and put it in RIZAMO_API_KEY. RIZAMO_API_URL is optional, for another
// environment than production. Docs: https://docs.rizamo.com

let client: RizamoClient | undefined;

/** The server has no API key: a setup problem, not the person's. */
export class RizamoSetupError extends Error {
  override name = "RizamoSetupError";
}

/** The client, made once per server process. */
export function rizamo(): RizamoClient {
  if (client) return client;
  const apiKey = process.env.RIZAMO_API_KEY;
  if (!apiKey) throw new RizamoSetupError("RIZAMO_API_KEY is not set. Make an API key in Rizamo (Developers, API keys) and add it to your environment.");
  client = new RizamoClient({ apiKey, environment: process.env.RIZAMO_API_URL || RizamoEnvironment.Production });
  return client;
}

/** An API error as Rizamo sends it: the HTTP status, a code to branch on, a message for a person, and the request's id. */
export type RizamoProblem = { status: number | null; code: string | null; message: string; requestId: string | null };

/**
 * What went wrong, in a shape a server action can return to the browser. Rizamo's message says what to change; for a
 * key that does not work (401) or may not do this (403), and for anything else, the browser gets a plain message and
 * the details stay in your server's log.
 */
export function rizamoProblem(error: unknown): RizamoProblem {
  if (error instanceof RizamoError) {
    const body = (error.body ?? {}) as { error?: { code?: unknown; message?: unknown }; requestId?: unknown };
    const status = error.statusCode ?? null;
    const code = typeof body.error?.code === "string" ? body.error.code : null;
    const requestId = typeof body.requestId === "string" ? body.requestId : (error.requestId ?? null);
    const shown = status !== null && status >= 400 && status < 500 && status !== 401 && status !== 403 && typeof body.error?.message === "string";
    if (!shown) console.error("Rizamo API error", { status, code, requestId, message: error.message });
    return { status, code, message: shown ? (body.error!.message as string) : "Rizamo could not do this right now. Try again in a moment.", requestId };
  }
  if (error instanceof RizamoSetupError) {
    console.error(error.message);
    return { status: null, code: null, message: "Rizamo is not set up on this server yet.", requestId: null };
  }
  console.error("Rizamo call failed", error);
  return { status: null, code: null, message: "Rizamo could not be reached. Try again in a moment.", requestId: null };
}
