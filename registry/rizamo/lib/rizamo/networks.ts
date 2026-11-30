// The networks Rizamo publishes to, and the few rules the previews and the composer need.
// Copied from Rizamo's own rules (packages/facts in Rizamo's code, as of 2026-11-30); the public pages are
// https://docs.rizamo.com/channels. When you publish, the API checks every rule again and answers with what to change.

export type Network = "instagram" | "facebook" | "tiktok" | "threads" | "linkedin" | "youtube" | "google" | "pinterest" | "x";

export type PostFormat = "feed" | "carousel" | "reel" | "story" | "video" | "short" | "photo" | "document" | "pin" | "event" | "offer";

export type MediaKind = "image" | "video" | "document";

/** Every network, in menu order. `live`: Rizamo publishes to it today. Pinterest and X are coming. */
export const NETWORKS: readonly { key: Network; name: string; short?: string; live: boolean }[] = [
  { key: "instagram", name: "Instagram", live: true },
  { key: "facebook", name: "Facebook", live: true },
  { key: "tiktok", name: "TikTok", live: true },
  { key: "threads", name: "Threads", live: true },
  { key: "linkedin", name: "LinkedIn", live: true },
  { key: "youtube", name: "YouTube", live: true },
  { key: "google", name: "Google Business Profile", short: "Google Business", live: true },
  { key: "pinterest", name: "Pinterest", live: false },
  { key: "x", name: "X", live: false },
];

/** The networks Rizamo publishes to today. */
export const LIVE_NETWORKS: readonly Network[] = NETWORKS.filter((n) => n.live).map((n) => n.key);

export const networkName = (network: Network) => NETWORKS.find((n) => n.key === network)?.name ?? network;

/** A shorter name for menus: "Google Business". */
export const networkShortName = (network: Network) => {
  const found = NETWORKS.find((n) => n.key === network);
  return found?.short ?? found?.name ?? network;
};

/** What each network can publish. Google Business Profile's update is a `feed` post. */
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
 * How a network counts a caption. `utf16`: as JavaScript's `length` (TikTok). `codePoints`: an emoji is one (Meta,
 * LinkedIn, Google). `emojiBytes`: a character is one, an emoji its UTF-8 bytes (Threads). `bytes`: every character its
 * UTF-8 bytes (YouTube's description).
 */
export type TextUnit = "utf16" | "codePoints" | "emojiBytes" | "bytes";

/** The longest caption each network takes, in its own unit. TikTok photo posts take 4,000. */
export const TEXT_LIMITS: Record<Network, { unit: TextUnit; default: number } & Partial<Record<PostFormat, number>>> = {
  instagram: { unit: "codePoints", default: 2200 },
  facebook: { unit: "codePoints", default: 63206 },
  tiktok: { unit: "utf16", default: 2200, photo: 4000 },
  threads: { unit: "emojiBytes", default: 500 },
  linkedin: { unit: "codePoints", default: 3000 },
  youtube: { unit: "bytes", default: 5000 },
  google: { unit: "codePoints", default: 1500 },
  // Not live yet: the networks' own published limits.
  pinterest: { unit: "codePoints", default: 500 },
  x: { unit: "codePoints", default: 280 },
};

/** The longest text a format takes. */
export function charLimit(network: Network, format: PostFormat): number {
  const limits = TEXT_LIMITS[network];
  return limits[format] ?? limits.default;
}

/** Code points that belong to an emoji: pictographs, skin tones, flags' letters, joiners and the emoji variation selector. */
const EMOJI_PART = /\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|‍|️|⃣/u;

/** The bytes a code point takes in UTF-8. */
const utf8Bytes = (cp: number) => (cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4);

/** A text's length as its network counts it. */
export function textLength(network: Network, text: string): number {
  const unit = TEXT_LIMITS[network].unit;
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
