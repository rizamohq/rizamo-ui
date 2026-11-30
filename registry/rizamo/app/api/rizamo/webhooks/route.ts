import { rizamoWebhookHandler } from "@/lib/rizamo/webhooks";

// Rizamo's webhooks arrive here: POST /api/rizamo/webhooks. Add this address as an endpoint in Rizamo (Developers,
// Webhooks, or POST /v1/webhooks) and put the secret it shows once, whsec_..., in RIZAMO_WEBHOOK_SECRET.
// Each delivery is verified before your code sees it. Docs: https://docs.rizamo.com/webhooks

export const POST = rizamoWebhookHandler({
  secret: process.env.RIZAMO_WEBHOOK_SECRET ?? "",
  async onEvent(event, { webhookId }) {
    // The same delivery can arrive twice and out of order: skip a webhookId you already handled, and order one
    // post's or account's events by `event.at`. Answer within 15 seconds; do slow work after answering.
    switch (event.type) {
      case "post.published":
        console.log(`Published: ${event.summary}`, event.data.published.map((t) => t.url));
        break;
      case "post.failed":
        console.warn(`Failed: ${event.summary}`, event.data.failed.map((t) => t.error));
        break;
      case "account.connected":
        console.log(`Connected ${event.data.network} ${event.data.handle}`);
        break;
      default:
        console.log(`Rizamo event ${event.type} (${webhookId}): ${event.summary}`);
    }
  },
});
