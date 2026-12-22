# Rizamo UI

Social post previews, a post composer, and Next.js blocks to connect accounts, publish and receive webhooks with [Rizamo](https://rizamo.com), as a [shadcn/ui](https://ui.shadcn.com) registry.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/previews-dark.jpg">
  <img alt="Post previews for Instagram, TikTok, Threads and LinkedIn" src="docs/previews-light.jpg" width="570">
</picture>

Try them without installing anything at [rizamo.com/tools/post-preview](https://rizamo.com/tools/post-preview/).

## Install

In an app with shadcn/ui (`npx shadcn@latest init`):

```bash
npx shadcn@latest add https://rizamo.com/r/post-preview.json
```

Once `@rizamo` is in the [shadcn directory](https://ui.shadcn.com/docs/directory), the short name works too: `npx shadcn@latest add @rizamo/post-preview`. Until then, add `"registries": { "@rizamo": "https://rizamo.com/r/{name}.json" }` to `components.json` for it.

| Item | What it adds | Needs |
| --- | --- | --- |
| `post-preview` | `<PostPreview network="instagram" ... />` and one component per network: Instagram, Facebook, TikTok, Threads, LinkedIn, YouTube, Google Business Profile, X, Bluesky, Telegram, Discord (Pinterest coming). Feed posts, carousels, reels, stories, Shorts, documents, channel messages and forum posts. | Nothing: no account or API |
| `post-composer` | `<PostComposer />`: the text with each network's character count, a network picker, a media list and live previews | Nothing |
| `network-icon` | `<NetworkIcon />` and each network's formats and caption limits | Nothing |
| `connect-accounts-button` | `<ConnectAccountsButton network="instagram" />`: a connect link made on your server; the person logs in on the network with no Rizamo account | `RIZAMO_API_KEY`, `RIZAMO_PROFILE_ID` |
| `publish-action` | `createRizamoPost()`: a server action that creates a post as a draft, with an Idempotency-Key | `RIZAMO_API_KEY`, `RIZAMO_PROFILE_ID` |
| `webhook-route` | `app/api/rizamo/webhooks/route.ts`: verifies each delivery's Standard Webhooks signature and hands typed events to your code | `RIZAMO_WEBHOOK_SECRET` |

```tsx
import { PostPreview } from "@/components/rizamo/post-preview";

<PostPreview
  network="instagram"
  format="carousel"
  author={{ name: "Café Lumen", handle: "cafelumen", avatarUrl: "/avatar.jpg" }}
  text="Winter menu is here."
  media={[{ type: "image", url: "/menu-1.jpg" }, { type: "image", url: "/menu-2.jpg" }]}
/>;
```

`<PostComposer />`, here in a new shadcn/ui app with its default theme:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/composer-dark.jpg">
  <img alt="Post composer with networks, text counts, media and a live Instagram preview" src="docs/composer-light.jpg" width="760">
</picture>

```tsx
import { PostComposer } from "@/components/rizamo/post-composer";

<PostComposer
  author={{ name: "Café Lumen", handle: "cafelumen" }}
  onSubmit={async (draft) => {
    // draft.text, draft.networks, draft.formats and draft.media; save it with publish-action's createRizamoPost
  }}
/>;
```

The connect button and the publish action are server actions: anyone who can open your app can call them, so edit `authorize()` in `lib/rizamo/connect.ts` and `lib/rizamo/publish.ts` to check your own session first. Until you do, both work only while you develop (`next dev`) and refuse every call in a deployed app. Give `createRizamoPost` one `idempotencyKey` per post (`crypto.randomUUID()` when the form opens) and the same key on a retry.

## Develop

```bash
npm ci
npm run typecheck && npm run lint && npm test
npm run build    # public/r/*.json, commit it with the source
npm run serve    # http://localhost:4400/r/{name}.json, to try items in an app
```

## Links

- [Rizamo docs](https://docs.rizamo.com) and [llms.txt](https://docs.rizamo.com/llms.txt)
- [Connecting accounts](https://docs.rizamo.com/connecting-accounts), [Publishing](https://docs.rizamo.com/publishing), [Webhooks](https://docs.rizamo.com/webhooks)
- [TypeScript SDK](https://www.npmjs.com/package/rizamo) and the [MCP server](https://mcp.rizamo.com/mcp)

Network marks are from [Simple Icons](https://simpleicons.org) (CC0 1.0) and remain their owners' trademarks; Simple Icons has no LinkedIn mark, so LinkedIn is drawn as text. Code under the [MIT License](LICENSE).
