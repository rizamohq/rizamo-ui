// The networks Rizamo publishes to, and the few rules the previews and the composer need.
// Copied from Rizamo's own rules (packages/facts in Rizamo's code, as of 2026-12-22); the public pages are
// https://docs.rizamo.com/channels. When you publish, the API checks every rule again and answers with what to change.

export type Network = "instagram" | "facebook" | "tiktok" | "threads" | "linkedin" | "youtube" | "google" | "pinterest" | "x" | "bluesky" | "telegram" | "discord";

export type PostFormat = "feed" | "carousel" | "reel" | "story" | "video" | "short" | "photo" | "document" | "pin" | "event" | "offer";

export type MediaKind = "image" | "video" | "document";

/** Every network, in menu order. `live`: Rizamo publishes to it today. Pinterest is coming. */
export const NETWORKS: readonly { key: Network; name: string; short?: string; live: boolean }[] = [
  { key: "instagram", name: "Instagram", live: true },
  { key: "facebook", name: "Facebook", live: true },
  { key: "tiktok", name: "TikTok", live: true },
  { key: "threads", name: "Threads", live: true },
  { key: "linkedin", name: "LinkedIn", live: true },
  { key: "youtube", name: "YouTube", live: true },
  { key: "google", name: "Google Business Profile", short: "Google Business", live: true },
  { key: "pinterest", name: "Pinterest", live: false },
  { key: "x", name: "X", live: true },
  { key: "bluesky", name: "Bluesky", live: true },
  { key: "telegram", name: "Telegram", live: true },
  { key: "discord", name: "Discord", live: true },
];

/** The networks Rizamo publishes to today. */
export const LIVE_NETWORKS: readonly Network[] = NETWORKS.filter((n) => n.live).map((n) => n.key);

export const networkName = (network: Network) => NETWORKS.find((n) => n.key === network)?.name ?? network;

/** A shorter name for menus: "Google Business". */
export const networkShortName = (network: Network) => {
  const found = NETWORKS.find((n) => n.key === network);
  return found?.short ?? found?.name ?? network;
};

/**
 * What each network can publish. Google Business Profile's update is a `feed` post. Bluesky, Telegram and Discord have
 * one kind each: a post, a channel's message, and a message in a Discord channel or a forum's post.
 */
export const FORMATS_BY_NETWORK: Record<Network, readonly PostFormat[]> = {
  instagram: ["feed", "carousel", "reel", "story"],
  facebook: ["feed", "reel", "story"],
  tiktok: ["video", "photo"],
  threads: ["feed", "carousel"],
  linkedin: ["feed", "document"],
  youtube: ["video", "short"],
  google: ["feed", "event", "offer"],
  pinterest: ["pin"],
  x: ["feed"],
  bluesky: ["feed"],
  telegram: ["feed"],
  discord: ["feed"],
};

/** A format as people call it on that network. */
export function formatName(network: Network, format: PostFormat): string {
  if (network === "google" && format === "feed") return "Update";
  if (network === "tiktok" && format === "photo") return "Photos";
  const names: Record<PostFormat, string> = {
    feed: "Post",
    carousel: "Carousel",
    reel: "Reel",
    story: "Story",
    video: "Video",
    short: "Short",
    photo: "Photo",
    document: "Document",
    pin: "Pin",
    event: "Event",
    offer: "Offer",
  };
  return names[format];
}

/**
 * The format a post most likely gets from its files: a PDF alone is a LinkedIn document, one video a reel (a Short on
 * YouTube when it is known to be upright), several files a carousel (photos on TikTok), anything else a feed post. Rizamo's API
 * decides the real one when a target names no format, also from the video's length.
 */
export function suggestFormat(network: Network, media: readonly { type: MediaKind; width?: number | null; height?: number | null }[]): PostFormat {
  const formats = FORMATS_BY_NETWORK[network];
  const pick = (...wanted: PostFormat[]) => wanted.find((f) => formats.includes(f));
  const [first] = media;
  if (media.length === 1 && first?.type === "document" && formats.includes("document")) return "document";
  const files = media.filter((m) => m.type !== "document");
  const videos = files.filter((m) => m.type === "video").length;
  if (videos === 1 && files.length === 1) {
    // A Short only when it is known to be upright (or square); a video of unknown shape is a regular video.
    if (network === "youtube") return first?.width && first.height && first.width <= first.height ? "short" : "video";
    return pick("reel", "video", "feed") ?? formats[0]!;
  }
  if (files.length > 1) return pick("carousel", "photo", "feed") ?? formats[0]!;
  if (files.length === 1) return pick("feed", "photo") ?? formats[0]!;
  return pick("feed") ?? formats[0]!;
}

/**
 * How a network counts a caption. `utf16`: as JavaScript's `length` (TikTok, Telegram, Discord). `codePoints`: an emoji
 * is one (Meta, LinkedIn, Google). `emojiBytes`: a character is one, an emoji its UTF-8 bytes (Threads). `bytes`: every
 * character its UTF-8 bytes (YouTube's description). `graphemes`: what a person sees as one character, a family emoji
 * one (Bluesky). `weighted`: X's count, Latin letters 1, other scripts and every emoji 2, a link 23 (`xTextLength`).
 */
export type TextUnit = "utf16" | "codePoints" | "emojiBytes" | "bytes" | "graphemes" | "weighted";

/**
 * The longest caption each network takes, in its own unit. TikTok photo posts take 4,000. Telegram's text is 4,096,
 * its caption under files 1,024 (`withFiles`). Bluesky also caps a post at 3,000 UTF-8 bytes, which only long emoji or
 * scripts of 3 bytes a character reach. A Premium X account takes 25,000.
 */
export const TEXT_LIMITS: Record<Network, { unit: TextUnit; default: number; withFiles?: number } & Partial<Record<PostFormat, number>>> = {
  instagram: { unit: "codePoints", default: 2200 },
  facebook: { unit: "codePoints", default: 63206 },
  tiktok: { unit: "utf16", default: 2200, photo: 4000 },
  threads: { unit: "emojiBytes", default: 500 },
  linkedin: { unit: "codePoints", default: 3000 },
  youtube: { unit: "bytes", default: 5000 },
  google: { unit: "codePoints", default: 1500 },
  x: { unit: "weighted", default: 280 },
  bluesky: { unit: "graphemes", default: 300 },
  telegram: { unit: "utf16", default: 4096, withFiles: 1024 },
  discord: { unit: "utf16", default: 2000 },
  // Not live yet: the Pin's description.
  pinterest: { unit: "codePoints", default: 800 },
};

/** The longest text a format takes; `files`, the post's count of files, where a network takes less under files (Telegram). */
export function charLimit(network: Network, format: PostFormat, files = 0): number {
  const limits = TEXT_LIMITS[network];
  return files > 0 && limits.withFiles !== undefined ? limits.withFiles : (limits[format] ?? limits.default);
}

/**
 * How many files a format takes, and of which type. `min` 0: text alone is fine. `videoAlone`: a video must be the
 * post's only file; without it, images and videos mix. A PDF goes out only as a LinkedIn document.
 */
export type MediaCount = { min: number; max: number; types: readonly MediaKind[]; videoAlone?: true };

export const FORMAT_MEDIA: Record<Network, Partial<Record<PostFormat, MediaCount>>> = {
  instagram: {
    feed: { min: 1, max: 10, types: ["image", "video"] },
    carousel: { min: 2, max: 10, types: ["image", "video"] },
    reel: { min: 1, max: 1, types: ["video"] },
    story: { min: 1, max: 1, types: ["image", "video"] },
  },
  facebook: {
    feed: { min: 0, max: Number.POSITIVE_INFINITY, types: ["image", "video"], videoAlone: true },
    reel: { min: 1, max: 1, types: ["video"], videoAlone: true },
    story: { min: 1, max: 1, types: ["image", "video"], videoAlone: true },
  },
  tiktok: {
    video: { min: 1, max: 1, types: ["video"] },
    photo: { min: 1, max: 35, types: ["image"] },
  },
  threads: {
    feed: { min: 0, max: 1, types: ["image", "video"] },
    carousel: { min: 2, max: 20, types: ["image", "video"] },
  },
  linkedin: {
    feed: { min: 0, max: 20, types: ["image", "video"], videoAlone: true },
    document: { min: 1, max: 1, types: ["document"] },
  },
  youtube: {
    video: { min: 1, max: 1, types: ["video"] },
    short: { min: 1, max: 1, types: ["video"] },
  },
  google: {
    feed: { min: 0, max: 1, types: ["image"] },
    event: { min: 0, max: 1, types: ["image"] },
    offer: { min: 0, max: 1, types: ["image"] },
  },
  x: { feed: { min: 0, max: 20, types: ["image", "video"], videoAlone: true } },
  // Text alone, up to 4 images, or one video.
  bluesky: { feed: { min: 0, max: 4, types: ["image", "video"], videoAlone: true } },
  // Text alone, one photo, one video, or an album of 2 to 10 mixed.
  telegram: { feed: { min: 0, max: 10, types: ["image", "video"] } },
  // Text alone or up to 10 files in one message, mixed; a media channel's post needs one.
  discord: { feed: { min: 0, max: 10, types: ["image", "video"] } },
  pinterest: { pin: { min: 1, max: 5, types: ["image", "video"], videoAlone: true } },
};

/** The files a format shows: those of its types, at most its `max`, and a video alone where it must be. */
export function filesShown<T extends { type: MediaKind }>(network: Network, format: PostFormat, media: readonly T[]): T[] {
  const rule = FORMAT_MEDIA[network][format];
  if (!rule) return [...media];
  const taken = media.filter((m) => rule.types.includes(m.type));
  if (rule.videoAlone && taken[0]?.type === "video") return taken.slice(0, 1);
  return taken.filter((m) => !rule.videoAlone || m.type !== "video").slice(0, rule.max);
}

/** Code points that belong to an emoji: pictographs, skin tones, flags' letters, joiners and the emoji variation selector. */
const EMOJI_PART = /\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|‍|️|⃣/u;

/** The bytes a code point takes in UTF-8. */
const utf8Bytes = (cp: number) => (cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4);

/** A text's graphemes, as a person sees its characters: an emoji with a skin tone, or a flag, is one. */
function graphemes(text: string): number {
  let count = 0;
  for (const _ of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)) count++;
  return count;
}

/** How long X counts a link: every link goes through t.co, 23 characters whatever its own length. */
const X_LINK_LENGTH = 23;

/** Code points X counts as 1 (twitter-text's configuration v3): Latin, Greek, Cyrillic and most scripts, spaces and punctuation. */
const X_LIGHT: readonly [number, number][] = [
  [0, 4351],
  [8192, 8205],
  [8208, 8223],
  [8242, 8247],
];

/** Top-level domains a bare address (no https://) is a link with, as X reads text: the common generic ones. */
const X_GENERIC_TLDS =
  "com|net|org|edu|gov|mil|int|info|biz|name|pro|app|dev|xyz|online|site|store|shop|tech|blog|news|live|link|page|club|top|art|design|agency|studio|media|cloud|email|io|ai|co|tv|me|ly|gg";

/**
 * The links X finds in a text: an address with http:// or https://, a bare one whose ending is a common generic one
 * (`rizamo.com/pricing`), or any two letters followed by a path (`bit.ly/x`). An email address or a handle is none.
 */
function xLinks(text: string): string[] {
  const pattern = new RegExp(
    `(?<![@\\w.\\-/])(?:https?:\\/\\/[^\\s<>"]+|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+(?:(?:${X_GENERIC_TLDS})(?![a-z0-9-])(?:\\/[^\\s<>"]*)?|[a-z]{2}\\/[^\\s<>"]+))`,
    "giu",
  );
  return Array.from(text.matchAll(pattern), (match) => match[0].replace(/[).,!?;:'"]+$/, ""));
}

/**
 * A post's length as X counts it (X's "Counting characters" and twitter-text v3): the text in NFC, each link 23, each
 * emoji 2 however many code points make it, every other code point 1 in `X_LIGHT` and 2 outside.
 */
export function xTextLength(text: string): number {
  let rest = text.normalize("NFC");
  let total = 0;
  for (const link of xLinks(rest)) {
    rest = rest.replace(link, " ");
    total += X_LINK_LENGTH - 1;
  }
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(rest)) {
    if (EMOJI_PART.test(segment)) {
      total += 2;
      continue;
    }
    for (const c of segment) {
      const cp = c.codePointAt(0)!;
      total += X_LIGHT.some(([from, to]) => cp >= from && cp <= to) ? 1 : 2;
    }
  }
  return total;
}

/** A text's length as its network counts it. */
export function textLength(network: Network, text: string): number {
  const unit = TEXT_LIMITS[network].unit;
  if (unit === "graphemes") return graphemes(text);
  if (unit === "weighted") return xTextLength(text);
  if (unit === "codePoints") return [...text].length;
  if (unit === "emojiBytes") return [...text].reduce((n, c) => n + (EMOJI_PART.test(c) ? utf8Bytes(c.codePointAt(0)!) : 1), 0);
  if (unit === "bytes") return [...text].reduce((n, c) => n + utf8Bytes(c.codePointAt(0)!), 0);
  return text.length;
}

/**
 * Instagram's feed shows images between these shapes (width over height). Rizamo sends one outside them whole over a
 * blurred copy of itself, and the preview shows it the same way.
 */
export const INSTAGRAM_FEED_RATIO = { min: 9 / 16, max: 1.91 } as const;

/** Two letters for an avatar: the first of two words, or the first two of one ("Acme Coffee" AC, "rizamo" RI). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0]![0], words[1]![0]] : Array.from((words[0] ?? "").slice(0, 2));
  return letters.join("").toUpperCase();
}

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat("en");

/** 1.2K, 3.4M. */
export const formatCompact = (n: number) => compact.format(n);
/** 1,234. */
export const formatNumber = (n: number) => whole.format(Math.round(n));
