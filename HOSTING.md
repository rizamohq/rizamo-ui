# Hosting the registry at rizamo.com/r

Draft for review. Nothing here is live yet.

## Recommendation

Serve the built files as static assets of the site, `apps/www` in Rizamo's monorepo, at `https://rizamo.com/r/{name}.json`.

- The site is a Cloudflare Worker with static assets (`apps/www/wrangler.jsonc`, `assets.directory: ./dist`). Files in `apps/www/public/` are copied to `dist/` by the build and served as they are.
- `run_worker_first` lists only `/`, `/*/` and `/rz/*`, so `/r/post-preview.json` is a plain asset: no Worker request, cached at Cloudflare's edge, with the content type of its extension.
- Nothing on the site uses `/r/` today (checked `apps/www/src`, `public/_redirects`).

### Steps

1. Copy this repo's `public/r/*.json` to `apps/www/public/r/` in a pull request to the monorepo. `registry.json` must be there too: the shadcn directory expects `/r/registry.json` beside the items.
2. Add one rule to `apps/www/public/_headers` (Cloudflare reads at most 100 rules there, and `scripts/prerender.mjs` adds more at build time, so count them first):

   ```
   # The shadcn registry (github.com/rizamohq/rizamo-ui): read by the shadcn CLI, and by tools that fetch it from a browser.
   /r/*
     Access-Control-Allow-Origin: *
     Cache-Control: public, max-age=3600
   ```

3. Deploy as usual (Deploy www, or Promote once the site follows production). Then check:

   ```bash
   curl -sI https://rizamo.com/r/registry.json        # 200, application/json, access-control-allow-origin: *
   curl -sI https://rizamo.com/r/missing.json         # 404
   npx shadcn@latest view https://rizamo.com/r/post-preview.json
   npx shadcn@latest add https://rizamo.com/r/post-composer.json --dry-run   # in a fresh app
   ```

4. Keep them in step: each change here is one pull request to the monorepo with the new `public/r`. Later, a workflow in this repo can open that pull request on each release tag (it needs a token that can open pull requests in the monorepo: Paulo's call).

A missing item gets the site's 404 page with status 404, which the shadcn CLI reports as not found. Items name each other by full address (`https://rizamo.com/r/client.json`), so they install from the URL without any `components.json` setup.

### Not recommended

- Proxying GitHub's raw files through the Worker: a Worker request per install, and installs break when GitHub is slow.
- A subdomain such as `ui.rizamo.com`: another deploy and DNS record for a few JSON files.

### In the monorepo, when this lands

- `apps/www/README.md`, "Static, in `public/`": add `r/`, the shadcn registry, synced from rizamohq/rizamo-ui.
- `docs/status.md`: one line once it is live, and the date of the shadcn pull request.
- A `.claude/rules/` line: changing a network, a caption limit or a format in `packages/facts` also needs `registry/rizamo/lib/rizamo/networks.ts` in rizamohq/rizamo-ui (its values are copies), and a webhook event type in `packages/contract` needs `lib/rizamo/webhooks.ts` there.

## shadcn directory entry (draft)

One pull request to [shadcn-ui/ui](https://github.com/shadcn-ui/ui), from Agrafador, adding this to `apps/v4/registry/directory.json` between `@riff` and `@roiui`, after `pnpm validate:registries` passes and `https://rizamo.com/r/registry.json` answers:

```json
{
  "name": "@rizamo",
  "homepage": "https://github.com/rizamohq/rizamo-ui",
  "url": "https://rizamo.com/r/{name}.json",
  "description": "Social post previews for Instagram, Facebook, TikTok, Threads, LinkedIn, YouTube, Google Business Profile, X, Bluesky, Telegram and Discord, a post composer, and Next.js blocks to connect accounts, publish through the Rizamo API and verify its webhooks.",
  "logo": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='8 8 48 48' fill='var(--foreground)'><title>Rizamo</title><path d='M18 56A10 10 0 0 1 8 46V18A10 10 0 0 1 18 8H46A10 10 0 0 1 46 28H38A10 10 0 0 0 28 38V46A10 10 0 0 1 18 56Z'/><circle cx='18' cy='18' r='10'/></svg>"
}
```

- `name` matches `registry.json`'s `"name": "rizamo"`, which Registry Health checks.
- `homepage` stays this repo: its README covers all seven items and links the free preview page (rizamo.com/tools/post-preview), which only shows `post-preview`.
- The logo is the one-colour mark (`brand/logo/mark-mono-root.svg`) with `fill='var(--foreground)'`, as most entries draw theirs, so it follows the directory's theme.
- Requirements from shadcn's docs, met: open source and public, valid `registry.json`, flat (`/registry.json` and `/{name}.json` at the root), and no `content` in `registry.json`'s `files` (`shadcn build` leaves it out).
