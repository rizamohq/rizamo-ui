"use client";

import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Eye,
  FileText,
  Globe,
  Hash,
  Heart,
  MessageCircle,
  MessagesSquare,
  Music2,
  Play,
  Repeat2,
  Send,
  Share2,
  ThumbsUp,
} from "lucide-react";
import { type CSSProperties, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { NetworkIcon } from "@/components/rizamo/network-icon";
import {
  filesShown,
  formatCompact,
  formatNumber,
  INSTAGRAM_FEED_RATIO,
  initials,
  type MediaKind,
  type Network,
  type PostFormat,
  suggestFormat,
} from "@/lib/rizamo/networks";
import { cn } from "@/lib/utils";

// How a post looks on each network, as Rizamo's own composer shows it (https://rizamo.com). Approximations for review:
// no account or API needed, and they follow the app's light or dark theme where the network's own screen does.
// A caption keeps its line breaks, as the networks do, and breaks a long link rather than running past the edge. One
// cut after a few lines (line-clamp) takes margin, never padding: the cut hides only what overflows the padding, so
// padding below it would show part of the next line.
// Every video, on every network, is the same `Video`: its cover or a frame of it until a click plays it.

/** Whose post it is. Without a picture the avatar shows the name's initials, on `color` or a neutral tile. */
export type PostPreviewAuthor = {
  /** The account's display name: "Café Lumen". */
  name: string;
  /** The account's handle, with or without @. Instagram, TikTok, Threads, X and Bluesky show it; the others show the name. */
  handle?: string;
  /** The account's picture. Initials show while it is missing or when it fails to load. */
  avatarUrl?: string | null;
  /** The initials tile's colour, any CSS colour. */
  color?: string;
};

/** A file as the preview shows it: its address (null until it has one), its type, its size when known, and a PDF's pages. */
export type PostPreviewMedia = {
  type: MediaKind;
  url: string | null;
  width?: number | null;
  height?: number | null;
  /** A PDF's page count, for a LinkedIn document. */
  pages?: number | null;
};

/** What a video shows before it plays: an image, or the frame `at` seconds in. Neither: its first frame. */
export type VideoCover = { url?: string | null; at?: number | null };

export type PostPreviewProps = {
  network: Network;
  /** How it goes out: a reel or a story fills an upright screen, a YouTube Short too, a TikTok photo post swipes. From the files when left out. */
  format?: PostFormat;
  author: PostPreviewAuthor;
  text: string;
  /** The files in order: several show one at a time where the network makes a carousel of them, the first alone elsewhere. */
  media?: PostPreviewMedia[];
  /** A single video's cover, as its network shows it before it plays. */
  cover?: VideoCover;
  likes?: number;
  comments?: number;
  /** Threads, X and Bluesky: the posts after the first, each shown under the one before. */
  chain?: string[];
  /** Threads' options that show on the post: its topic, a poll's answers, a link card's address. */
  threads?: { topicTag?: string; poll?: string[]; linkAttachment?: string };
  /** The title the network shows: a YouTube video's (the text's first line otherwise), a TikTok photo post's, a LinkedIn document's. */
  title?: string;
  /** Google Business Profile: the location's name, an event's or offer's title and dates, its button, an offer's coupon and terms. */
  google?: { name?: string; title?: string; when?: string; button?: string; coupon?: string; terms?: string };
  /** Telegram: the channel's subscribers, in its bar, and the message's views. */
  telegram?: { subscribers?: number; views?: number };
  /**
   * Discord: the channel's name, and a forum or media channel's post, its title and tags. A title makes it a forum post.
   * The message shows the author's name and picture: the server's, as Rizamo sends it.
   */
  discord?: { channel?: string; title?: string; tags?: string[] };
  className?: string;
};

/** One network's preview: the same props without `network`. */
export type NetworkPreviewProps = Omit<PostPreviewProps, "network">;

type Shown = Omit<PostPreviewProps, "format" | "media"> & { format: PostFormat; media: PostPreviewMedia[] };

/** Fills in what the props left out: the format from the files, and no PDF where only LinkedIn shows one. */
function resolve(props: PostPreviewProps): Shown {
  const given = props.media ?? [];
  const media = props.network === "linkedin" ? given : given.filter((m) => m.type !== "document");
  return { ...props, media, format: props.format ?? suggestFormat(props.network, media) };
}

/** The post as its network would show it. */
export function PostPreview(props: PostPreviewProps) {
  const shown = resolve(props);
  switch (shown.network) {
    case "instagram":
      return <Instagram {...shown} />;
    case "tiktok":
      return <TikTok {...shown} />;
    case "linkedin":
      return <LinkedIn {...shown} />;
    case "facebook":
      return <Facebook {...shown} />;
    case "threads":
    case "x":
      // X: a text-first post with its thread, drawn as Threads' as Rizamo's own composer does.
      return <Threads {...shown} />;
    case "bluesky":
      return <Bluesky {...shown} />;
    case "telegram":
      return <Telegram {...shown} />;
    case "discord":
      return <Discord {...shown} />;
    case "pinterest":
      return <Pinterest {...shown} />;
    case "youtube":
      return <YouTube {...shown} />;
    case "google":
      return <Google {...shown} />;
  }
}

export const InstagramPreview = (props: NetworkPreviewProps) => <PostPreview network="instagram" {...props} />;
export const FacebookPreview = (props: NetworkPreviewProps) => <PostPreview network="facebook" {...props} />;
export const TikTokPreview = (props: NetworkPreviewProps) => <PostPreview network="tiktok" {...props} />;
export const ThreadsPreview = (props: NetworkPreviewProps) => <PostPreview network="threads" {...props} />;
export const LinkedInPreview = (props: NetworkPreviewProps) => <PostPreview network="linkedin" {...props} />;
export const YouTubePreview = (props: NetworkPreviewProps) => <PostPreview network="youtube" {...props} />;
export const GoogleBusinessPreview = (props: NetworkPreviewProps) => <PostPreview network="google" {...props} />;
export const PinterestPreview = (props: NetworkPreviewProps) => <PostPreview network="pinterest" {...props} />;
export const XPreview = (props: NetworkPreviewProps) => <PostPreview network="x" {...props} />;
export const BlueskyPreview = (props: NetworkPreviewProps) => <PostPreview network="bluesky" {...props} />;
export const TelegramPreview = (props: NetworkPreviewProps) => <PostPreview network="telegram" {...props} />;
export const DiscordPreview = (props: NetworkPreviewProps) => <PostPreview network="discord" {...props} />;

/** The handle without its @: "cafelumen". From the name when there is none. */
const handleOf = (author: PostPreviewAuthor) => (author.handle?.trim() || author.name.toLowerCase().replace(/[^\p{L}\p{N}._]+/gu, "")).replace(/^@/, "");

/** Layout effects warn on the server in React 18: there, a plain effect, which never runs. */
const useClientLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** The account's picture, or its initials when there is none or it fails to load (a network's link expired). */
function Avatar({ author, size = 32, square = false, ring = false }: { author: PostPreviewAuthor; size?: number; square?: boolean; ring?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  const src = author.avatarUrl && author.avatarUrl !== failed ? author.avatarUrl : null;
  if (src) {
    return (
      <img
        src={src}
        onError={() => setFailed(src)}
        alt=""
        className={cn("shrink-0 object-cover", square ? "rounded-md" : "rounded-full", ring && "ring-2 ring-[#ff0069] ring-offset-2 ring-offset-card")}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center font-semibold leading-none",
        author.color ? "text-white" : "bg-muted text-muted-foreground",
        square ? "rounded-md" : "rounded-full",
        ring && "ring-2 ring-[#ff0069] ring-offset-2 ring-offset-card",
      )}
      style={{ width: size, height: size, background: author.color, fontSize: size * 0.38 }}
    >
      {initials(author.name)}
    </span>
  );
}

function Frame({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mx-auto w-full max-w-[360px] overflow-hidden rounded-2xl border bg-card text-sm text-card-foreground", className)}>{children}</div>;
}

/** The round play button every network's video shows while it waits. */
const PLAY = (
  <span className="flex size-12 items-center justify-center rounded-full bg-black/50 text-white">
    <Play className="ml-0.5 size-5 fill-white" />
  </span>
);

type VideoProps = {
  src: string;
  cover?: VideoCover;
  fit?: "cover" | "contain";
  /** What shows over it while it is paused. */
  play?: ReactNode;
  /** Which one it is, for its button's name: "2 of 5" in a carousel. */
  label?: string;
  /** Its width over its height, once known. */
  onRatio?: (ratio: number) => void;
  className?: string;
  style?: CSSProperties;
};

/**
 * A video as it waits on its network: its cover image when it has one, else the frame `cover.at` seconds in, else its
 * first frame. With no image the browser reads the start of the file (`preload="metadata"`) and is sent to that frame,
 * since Safari draws none on its own. A click anywhere on it plays it from the start with sound; another pauses it, as
 * the networks' own feeds and carousels do (no seek bar or volume). Another file is another player, from the start.
 */
function Video(props: VideoProps) {
  return <Player key={props.src} {...props} />;
}

function Player({ src, cover, fit = "cover", play = PLAY, label, onRatio, className, style }: VideoProps) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const started = useRef(false);
  const sought = useRef(false);
  const poster = cover?.url || undefined;
  /** Once its size and length are known: its shape, and, with no cover image, the frame to show. */
  const prepare = (video: HTMLVideoElement) => {
    if (video.videoWidth && video.videoHeight) onRatio?.(video.videoWidth / video.videoHeight);
    if (poster || started.current || sought.current) return;
    sought.current = true;
    const end = Number.isFinite(video.duration) ? Math.max(0, video.duration - 0.05) : Number.POSITIVE_INFINITY;
    video.currentTime = Math.min(end, Math.max(0.001, cover?.at ?? 0)) || 0.001;
  };
  const toggle = () => {
    const video = ref.current;
    if (!video) return;
    if (!video.paused) {
      video.pause();
      return;
    }
    // The frame shown was only its cover: it plays from the start.
    if (!started.current) {
      started.current = true;
      video.currentTime = 0;
    }
    video.muted = false;
    video.play().catch(() => {
      // A browser that refuses sound still plays it, muted.
      video.muted = true;
      video.play().catch(() => undefined);
    });
  };
  return (
    <div className={cn("relative overflow-hidden bg-black", className)} style={style}>
      <video
        ref={(video) => {
          ref.current = video;
          // Server-rendered, it may have read its start before React was there to hear it.
          if (video && video.readyState >= 1) prepare(video);
        }}
        src={src}
        poster={poster}
        preload="metadata"
        playsInline
        disablePictureInPicture
        onLoadedMetadata={(e) => prepare(e.currentTarget)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className={cn("size-full", fit === "cover" ? "object-cover" : "object-contain")}
      />
      <button
        type="button"
        aria-label={`${playing ? "Pause" : "Play"} video${label ? ` ${label}` : ""}`}
        onClick={toggle}
        className="absolute inset-0 flex items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        {!playing && play}
      </button>
    </div>
  );
}

/** One file filling its box: a picture, or a video that plays on a click. A grey box until it has an address. */
function Media({ file, cover, fit = "cover", label, className }: { file?: PostPreviewMedia; cover?: VideoCover; fit?: "cover" | "contain"; label?: string; className?: string }) {
  if (!file?.url) return <div className={cn("w-full bg-muted", className)} />;
  if (file.type === "video") return <Video src={file.url} cover={cover} fit={fit} label={label} className={cn("w-full", className)} />;
  return <img src={file.url} alt="" draggable={false} className={cn("w-full", fit === "cover" ? "object-cover" : "object-contain", className)} />;
}

/** A picture whole in its box over a blurred copy of itself, as Instagram's feed and stories show one of another shape. */
function Whole({ src, className }: { src: string; className?: string }) {
  return (
    <div className={cn("overflow-hidden", className)}>
      <img src={src} alt="" aria-hidden draggable={false} className="absolute inset-0 size-full scale-110 object-cover brightness-90 blur-xl" />
      <img src={src} alt="" draggable={false} className="relative size-full object-contain" />
    </div>
  );
}

const ratioOf = (file?: PostPreviewMedia) => (file?.width && file.height ? file.width / file.height : null);

/**
 * A file's width over height: its given size, or what it measured as it loaded. A measure belongs to the file it was
 * taken from, so a file swapped in its place starts from its own size, never the old file's shape.
 */
function useRatio(file?: PostPreviewMedia) {
  const [measured, setMeasured] = useState<{ url: string; ratio: number } | null>(null);
  const url = file?.url;
  const ratio = url && measured?.url === url ? measured.ratio : ratioOf(file);
  const measure = (value: number) => {
    if (url && Number.isFinite(value) && value > 0) setMeasured((was) => (was?.url === url && was.ratio === value ? was : { url, ratio: value }));
  };
  return [ratio, measure] as const;
}

/**
 * Measures a picture once it has loaded. Server-rendered, it may have loaded before React was there to hear its load
 * event, so its element is read as it mounts too.
 */
function measureOnLoad(measure: (ratio: number) => void) {
  return {
    ref: (img: HTMLImageElement | null) => {
      if (img?.complete && img.naturalWidth) measure(img.naturalWidth / img.naturalHeight);
    },
    onLoad: (e: { currentTarget: HTMLImageElement }) => measure(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight),
  };
}

/**
 * One file at its own shape, kept between `min` and `max` (width over height) and cut to it, as feeds show one. Its
 * size is known when given; a file without one is measured as it loads, and a picture keeps its own shape until then.
 */
function Shaped({ file, cover, min, max, className }: { file: PostPreviewMedia; cover?: VideoCover; min: number; max: number; className?: string }) {
  const [ratio, setRatio] = useRatio(file);
  if (!file.url) return null;
  const shape = (fallback?: number) => {
    const r = ratio ?? fallback;
    return r ? { aspectRatio: Math.min(max, Math.max(min, r)) } : undefined;
  };
  if (file.type === "video") return <Video src={file.url} cover={cover} onRatio={setRatio} className={cn("w-full", className)} style={shape(16 / 9)} />;
  return (
    <img src={file.url} alt="" draggable={false} {...measureOnLoad(setRatio)} className={cn("w-full object-cover", className)} style={shape()} />
  );
}

/** Which of several files shows. It moves only when someone asks: no autoplay. */
function useSlide(count: number) {
  const [index, setIndex] = useState(0);
  // Files can be taken out while it shows.
  const at = Math.min(index, Math.max(0, count - 1));
  return { at, count, go: (step: number) => setIndex(Math.min(count - 1, Math.max(0, at + step))) };
}
type Slide = ReturnType<typeof useSlide>;

/** How far a finger or the pointer travels sideways before it counts as a swipe, in pixels. */
const SWIPE = 30;

/** "2 of 5": which file, for a video's button and the slide's name. */
const nth = (i: number, count: number) => `${i + 1} of ${count}`;

/** Previous and next on a carousel: 40 px on a phone, and shown where there is no hover to reveal them. */
const ARROW =
  "absolute top-1/2 z-10 flex size-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-black shadow-md outline-none transition-opacity focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring max-md:size-10 [&_svg]:size-4";

/** Pauses the videos of every slide in `track` that `out` says is off screen. */
function pauseOff(track: HTMLElement | null, out: (slide: Element, i: number) => boolean) {
  Array.from(track?.children ?? []).forEach((el, i) => {
    if (out(el, i)) el.querySelectorAll("video").forEach((v) => v.pause());
  });
}

/**
 * Several files, one at a time: a swipe (a drag with the mouse), previous and next, or the arrow keys move between
 * them. `arrows` "hover" shows the buttons on hover or focus, as Instagram does. `dots` puts the position on the files;
 * Instagram shows it under them instead (`Dots`). A video that leaves the screen stops.
 */
function Slides({
  slide,
  children,
  arrows = "hover",
  dots = false,
  className,
  arrowsClassName,
  dotsClassName,
}: {
  slide: Slide;
  children: ReactNode[];
  arrows?: "hover" | "always";
  dots?: boolean;
  className?: string;
  arrowsClassName?: string;
  dotsClassName?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  // After every render, as slides come and go: those off screen take no focus or clicks (inert), and their videos stop.
  useEffect(() => {
    Array.from(track.current?.children ?? []).forEach((el, i) => {
      (el as HTMLElement).inert = i !== slide.at;
    });
    pauseOff(track.current, (_, i) => i !== slide.at);
  });
  const arrow = (step: -1 | 1) => {
    const can = step < 0 ? slide.at > 0 : slide.at < slide.count - 1;
    return (
      <button
        type="button"
        aria-label={step < 0 ? "Previous slide" : "Next slide"}
        // Not disabled at the ends, so it keeps the focus: hidden from the pointer, and a press does nothing.
        aria-disabled={!can}
        onClick={() => can && slide.go(step)}
        className={cn(
          ARROW,
          step < 0 ? "left-2" : "right-2",
          !can ? "pointer-events-none opacity-0" : arrows === "hover" && "opacity-0 group-hover/slides:opacity-100 pointer-coarse:opacity-100",
          arrowsClassName,
        )}
      >
        {step < 0 ? <ChevronLeft /> : <ChevronRight />}
      </button>
    );
  };
  return (
    <div
      role="group"
      aria-roledescription="carousel"
      aria-label={`${slide.count} files`}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        slide.go(e.key === "ArrowLeft" ? -1 : 1);
      }}
      // Sideways moves are the carousel's; up and down still scroll the page.
      onPointerDown={(e) => {
        from.current = { x: e.clientX, y: e.clientY };
        swiped.current = false;
      }}
      onPointerUp={(e) => {
        const start = from.current;
        from.current = null;
        if (!start) return;
        const dx = e.clientX - start.x;
        if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(e.clientY - start.y)) return;
        swiped.current = true;
        slide.go(dx < 0 ? 1 : -1);
      }}
      onPointerCancel={() => {
        from.current = null;
      }}
      // A swipe that ends on a video does not also play it.
      onClickCapture={(e) => {
        if (!swiped.current) return;
        swiped.current = false;
        e.stopPropagation();
      }}
      onDragStart={(e) => e.preventDefault()}
      className={cn("group/slides relative touch-pan-y overflow-hidden select-none", className)}
    >
      <div ref={track} className="flex h-full transition-transform duration-300 motion-reduce:transition-none" style={{ transform: `translateX(-${slide.at * 100}%)` }}>
        {children.map((child, i) => (
          <div key={i} role="group" aria-roledescription="slide" aria-label={nth(i, slide.count)} className="relative w-full shrink-0 overflow-hidden">
            {child}
          </div>
        ))}
      </div>
      <span aria-live="polite" className="sr-only">
        {nth(slide.at, slide.count)}
      </span>
      {arrow(-1)}
      {arrow(1)}
      {dots && <Dots slide={slide} className={cn("absolute bottom-2 left-1/2 z-10 -translate-x-1/2", dotsClassName)} />}
    </div>
  );
}

/** Where a carousel is: a dot per file, seven at most, the ones at a cut-off end smaller, as Instagram does. */
function Dots({ slide, className, on = "bg-white", off = "bg-white/50" }: { slide: Slide; className?: string; on?: string; off?: string }) {
  const start = Math.min(Math.max(0, slide.at - 3), Math.max(0, slide.count - 7));
  const end = Math.min(slide.count, start + 7);
  return (
    <span aria-hidden className={cn("flex items-center gap-1", className)}>
      {Array.from({ length: end - start }, (_, k) => start + k).map((i) => (
        <span key={i} className={cn("rounded-full transition-colors", i === slide.at ? on : off, (i === start && start > 0) || (i === end - 1 && end < slide.count) ? "size-1" : "size-1.5")} />
      ))}
    </span>
  );
}

/** Several files side by side, the next one showing at the edge, scrolled sideways: a swipe, or the arrows on hover. Threads shows a carousel so. */
function Strip({ media, className }: { media: PostPreviewMedia[]; className?: string }) {
  const row = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ start: true, end: false });
  const [first, setFirst] = useState(0);
  const frame = useRef(0);
  /** Where the row is: its ends for the arrows, the first file in view, and a video scrolled out stops. */
  const read = () => {
    const el = row.current;
    if (!el) return;
    const start = el.scrollLeft < 4;
    const end = el.scrollLeft + el.clientWidth > el.scrollWidth - 4;
    // The same ends keep the same state, so scrolling between them renders nothing.
    setEnds((was) => (was.start === start && was.end === end ? was : { start, end }));
    const box = el.getBoundingClientRect();
    const shown = Array.from(el.children)
      .map((child) => child.getBoundingClientRect())
      .map((r) => r.right > box.left + 1 && r.left < box.right - 1);
    setFirst(Math.max(0, shown.indexOf(true)));
    pauseOff(el, (_, i) => !shown[i]);
  };
  // Files that all fit need no arrows.
  useEffect(read, [media.length]);
  // A scroll is read once a frame, however many events it sends.
  const onScroll = () => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      read();
    });
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const by = (step: -1 | 1) => {
    const el = row.current;
    el?.scrollBy({ left: step * el.clientWidth * 0.65, behavior: "smooth" });
  };
  return (
    <div className={cn("group/strip relative", className)}>
      <div
        ref={row}
        role="group"
        aria-roledescription="carousel"
        aria-label={`${media.length} files`}
        onScroll={onScroll}
        className="flex snap-x snap-mandatory gap-1.5 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {media.map((m, i) => (
          <div key={i} role="group" aria-roledescription="slide" aria-label={nth(i, media.length)} className="w-[62%] shrink-0 snap-start overflow-hidden rounded-lg border">
            <Media file={m} label={nth(i, media.length)} className="aspect-[4/5]" />
          </div>
        ))}
      </div>
      <span aria-live="polite" className="sr-only">
        {nth(first, media.length)}
      </span>
      {([-1, 1] as const).map((step) => {
        const can = step < 0 ? !ends.start : !ends.end;
        return (
          <button
            key={step}
            type="button"
            aria-label={step < 0 ? "Previous slide" : "Next slide"}
            aria-disabled={!can}
            onClick={() => can && by(step)}
            className={cn(ARROW, step < 0 ? "left-1" : "right-1", can ? "opacity-0 group-hover/strip:opacity-100 pointer-coarse:opacity-100" : "pointer-events-none opacity-0")}
          >
            {step < 0 ? <ChevronLeft /> : <ChevronRight />}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Facebook shows a post's photos as a collage, not a carousel: two side by side, three or four with the first large
 * above the rest, five or more as two above three, the last with how many more there are.
 */
function Collage({ media }: { media: PostPreviewMedia[] }) {
  const tiles = media.slice(0, 5);
  const more = media.length - tiles.length;
  const grid = ["", "", "grid-cols-2 grid-rows-1", "grid-cols-2 grid-rows-[2fr_1fr]", "grid-cols-3 grid-rows-[2fr_1fr]", "grid-cols-6 grid-rows-[3fr_2fr]"][tiles.length];
  const span = (i: number) =>
    tiles.length === 3 ? (i === 0 ? "col-span-2" : "") : tiles.length === 4 ? (i === 0 ? "col-span-3" : "") : tiles.length === 5 ? (i < 2 ? "col-span-3" : "col-span-2") : "";
  return (
    <div className={cn("grid aspect-square gap-0.5", grid)}>
      {tiles.map((m, i) => (
        <div key={i} className={cn("relative min-h-0 overflow-hidden", span(i))}>
          <Media file={m} className="h-full" />
          {more > 0 && i === tiles.length - 1 && (
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/50 text-2xl font-semibold text-white">+{more}</span>
          )}
        </div>
      ))}
    </div>
  );
}

/** `count` rows of `size` files. */
const rows = (count: number, size: number) => Array.from({ length: count }, () => size);

/**
 * Several files in one message, as Discord, Telegram and Bluesky lay them out: two side by side, three with the first
 * tall on the left, four in a square, more in rows of three under a first row of what is left over. One file keeps its
 * own shape, between `min` and `max`.
 */
function Mosaic({ files, cover, min = 3 / 4, max = 1.91, className }: { files: PostPreviewMedia[]; cover?: VideoCover; min?: number; max?: number; className?: string }) {
  const [first] = files;
  if (!first) return null;
  if (files.length === 1) return <Shaped file={first} cover={cover} min={min} max={max} className={className} />;
  const tile = (m: PostPreviewMedia, i: number, span?: string) => (
    <div key={i} className={cn("relative min-h-0 overflow-hidden", span)}>
      <Media file={m} label={nth(i, files.length)} className="h-full" />
    </div>
  );
  if (files.length === 3) {
    return <div className={cn("grid aspect-[3/2] grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden", className)}>{files.map((m, i) => tile(m, i, i === 0 ? "row-span-2" : undefined))}</div>;
  }
  const rest = files.length % 3;
  const sizes = files.length === 2 || files.length === 4 ? rows(files.length / 2, 2) : [...(rest ? [rest] : []), ...rows(Math.floor(files.length / 3), 3)];
  const starts = sizes.map((_, r) => sizes.slice(0, r).reduce((a, b) => a + b, 0));
  return (
    <div className={cn("space-y-0.5 overflow-hidden", className)}>
      {sizes.map((n, r) => (
        // Square tiles, a row of one wide.
        <div key={r} className="grid gap-0.5" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, aspectRatio: n === 1 ? 16 / 9 : n }}>
          {files.slice(starts[r], starts[r]! + n).map((m, k) => tile(m, starts[r]! + k))}
        </div>
      ))}
    </div>
  );
}

/**
 * Instagram's feed takes images within a range of shapes (`INSTAGRAM_FEED_RATIO`). Rizamo sends one outside it whole
 * over a blurred copy of itself, and the preview shows it the same way. Video keeps its shape.
 */
function FittedMedia({ file, cover, label }: { file?: PostPreviewMedia; cover?: VideoCover; label?: string }) {
  const [measured, setRatio] = useRatio(file);
  const ratio = measured ?? 1;
  if (!file?.url) return <Media className="aspect-square" />;
  const shown = Math.min(INSTAGRAM_FEED_RATIO.max, Math.max(INSTAGRAM_FEED_RATIO.min, ratio));
  if (file.type === "video") return <Video src={file.url} cover={cover} fit="contain" label={label} onRatio={setRatio} className="w-full" style={{ aspectRatio: shown }} />;
  return (
    <div className="relative w-full overflow-hidden" style={{ aspectRatio: shown }}>
      {shown !== ratio && <img src={file.url} alt="" aria-hidden draggable={false} className="absolute inset-0 size-full scale-110 object-cover brightness-90 blur-xl" />}
      <img src={file.url} alt="" draggable={false} {...measureOnLoad(setRatio)} className="relative size-full object-contain" />
    </div>
  );
}

/** A count under an icon, as the upright formats stack them on the right. */
function Stat({ icon, label }: { icon: ReactNode; label?: string }) {
  return (
    <span className="flex flex-col items-center gap-0.5">
      {icon}
      {label}
    </span>
  );
}

/**
 * Instagram's and Facebook's reels and stories: an upright screen the file fills, a video whole on black and a picture
 * over a blurred copy of itself, with the network's buttons over it. A story shows no text: neither network's API takes any.
 */
function Upright({ network, format, author, text, media, cover, likes, comments, className }: Shown) {
  const instagram = network === "instagram";
  const name = instagram ? handleOf(author) : author.name;
  const file = media[0];
  return (
    <Frame className={cn("relative aspect-[9/16] max-w-[280px] bg-black text-white", className)}>
      {file?.url && file.type === "image" ? <Whole src={file.url} className="absolute inset-0" /> : <Media file={file} cover={cover} fit="contain" className="absolute inset-0 h-full" />}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/40" />
      {format === "story" ? (
        <>
          <div className="pointer-events-none absolute inset-x-2.5 top-2.5 space-y-2.5">
            <div className="h-0.5 rounded-full bg-white/90" />
            <div className="flex items-center gap-2 text-[13px]">
              <Avatar author={author} size={28} />
              <span className="font-semibold">{name}</span>
              <span className="text-white/70">now</span>
              <Ellipsis className="ml-auto size-4" />
            </div>
          </div>
          <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-center gap-3 [&_svg]:size-6">
            <span className="flex-1 rounded-full border border-white/60 px-3.5 py-2 text-[13px] text-white/90">{instagram ? "Send message" : "Reply..."}</span>
            {instagram ? (
              <>
                <Heart />
                <Send />
              </>
            ) : (
              <ThumbsUp />
            )}
          </div>
        </>
      ) : (
        <>
          <div className="pointer-events-none absolute top-3 left-3 text-base font-bold">Reels</div>
          <div className="pointer-events-none absolute right-2.5 bottom-4 flex flex-col items-center gap-4 text-xs font-semibold [&_svg]:size-6">
            <Stat icon={instagram ? <Heart /> : <ThumbsUp />} label={formatCompact(likes ?? 0)} />
            <Stat icon={<MessageCircle />} label={formatCompact(comments ?? 0)} />
            <Stat icon={instagram ? <Send /> : <Share2 />} label={instagram ? undefined : "Share"} />
            <Ellipsis />
            <Avatar author={author} size={24} square />
          </div>
          <div className="pointer-events-none absolute right-14 bottom-4 left-3 space-y-2">
            <div className="flex items-center gap-2 text-[13px] font-semibold">
              <Avatar author={author} size={28} />
              <span className="truncate">{name}</span>
              <span className="rounded-md border border-white/60 px-2 py-0.5 text-xs">Follow</span>
            </div>
            <p className="line-clamp-2 text-[13px] leading-snug break-words whitespace-pre-line">{text}</p>
            <div className="flex items-center gap-1.5 text-xs">
              <Music2 className="size-3.5 shrink-0" />
              <span className="truncate">{name} · Original audio</span>
            </div>
          </div>
        </>
      )}
    </Frame>
  );
}

function Instagram(props: Shown) {
  const { format, author, text, media, cover, likes, className } = props;
  const name = handleOf(author);
  const slide = useSlide(media.length);
  if (format === "reel" || format === "story") return <Upright {...props} />;
  return (
    <Frame className={className}>
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <Avatar author={author} size={30} ring />
        <span className="font-semibold">{name}</span>
        <Ellipsis className="ml-auto size-4 text-muted-foreground" />
      </div>
      {media.length > 1 ? (
        // A carousel takes the first file's shape: Instagram cuts the others to it.
        <Slides slide={slide}>
          {media.map((m, i) =>
            i === 0 ? <FittedMedia key={i} file={m} label={nth(i, media.length)} /> : <Media key={i} file={m} label={nth(i, media.length)} className="absolute inset-0 h-full" />,
          )}
        </Slides>
      ) : (
        <FittedMedia file={media[0]} cover={cover} />
      )}
      <div className="relative flex items-center gap-3.5 px-3 pt-2.5 [&_svg]:size-5">
        <Heart />
        <MessageCircle />
        <Send />
        {media.length > 1 && <Dots slide={slide} on="bg-[#0095f6]" off="bg-muted-foreground/40" className="absolute left-1/2 -translate-x-1/2" />}
        <Bookmark className="ml-auto" />
      </div>
      <div className="space-y-1 px-3 pt-2 pb-3">
        <div className="font-semibold">{likes ? `${formatNumber(likes)} likes` : "Be the first to like this"}</div>
        <p className="line-clamp-3 leading-snug break-words whitespace-pre-line">
          <span className="mr-1.5 font-semibold">{name}</span>
          {text}
        </p>
        <div className="text-xs text-muted-foreground uppercase">Just now</div>
      </div>
    </Frame>
  );
}

/**
 * TikTok's feed: an upright screen. A video whole on black; a photo post's pictures each whole on black, swiped
 * sideways (arrows on the web), dots at the bottom for where you are, and its title over the caption. The buttons on
 * the right and the sound turning at the bottom, as the app shows them.
 */
function TikTok({ format, author, text, media, cover, title, likes, comments, className }: Shown) {
  const slide = useSlide(media.length);
  const swipes = format === "photo" && media.length > 1;
  const name = handleOf(author);
  return (
    <Frame className={cn("relative aspect-[9/16] max-w-[280px] bg-black", className)}>
      {swipes ? (
        // The arrows sit above the buttons on the right, the dots under the caption.
        <Slides slide={slide} arrows="always" dots className="absolute inset-0" arrowsClassName="top-1/4" dotsClassName="bottom-2.5">
          {media.map((m, i) => (
            <Media key={i} file={m} fit="contain" label={nth(i, media.length)} className="h-full bg-black" />
          ))}
        </Slides>
      ) : (
        <Media file={media[0]} cover={cover} fit="contain" className="absolute inset-0 h-full bg-black" />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-black/30" />
      <div className="pointer-events-none absolute top-3 right-0 left-0 flex justify-center gap-4 text-sm font-semibold text-white/70">
        <span>Following</span>
        <span className="border-b-2 border-white pb-0.5 text-white">For You</span>
      </div>
      <div className="pointer-events-none absolute right-2 bottom-3 flex flex-col items-center gap-3 text-[11px] font-semibold text-white [&_svg]:size-6 [&_svg]:fill-white/95">
        <Avatar author={author} size={36} />
        <Stat icon={<Heart />} label={formatCompact(likes ?? 0)} />
        <Stat icon={<MessageCircle />} label={formatCompact(comments ?? 0)} />
        <Stat icon={<Share2 />} label="Share" />
        <span className="flex size-8 items-center justify-center rounded-full bg-black/70 ring-4 ring-white/10">
          <Avatar author={author} size={18} />
        </span>
      </div>
      <div className={cn("pointer-events-none absolute right-14 left-3 space-y-1 text-white", swipes ? "bottom-7" : "bottom-3")}>
        <div className="font-semibold">@{name}</div>
        {format === "photo" && title?.trim() && <div className="line-clamp-1 text-[13.5px] font-semibold break-words">{title.trim()}</div>}
        <p className="line-clamp-2 text-[13px] leading-snug break-words whitespace-pre-line">{text}</p>
        <div className="flex items-center gap-1.5 text-xs">
          <Music2 className="size-3.5 shrink-0" />
          <span className="truncate">original sound - {name}</span>
        </div>
      </div>
    </Frame>
  );
}

/**
 * A caption cut after three lines with "...see more" over the end of the last, as LinkedIn's feed shows a long one;
 * a click shows it whole. Whether it is cut is measured, so a short text never says more.
 */
function SeeMore({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  useClientLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setCut(!open && el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, open]);
  return (
    <div className={cn("relative", className)}>
      <p ref={ref} className={cn("leading-snug break-words whitespace-pre-line", !open && "line-clamp-3")}>
        {text}
      </p>
      {cut && (
        // Its line's height, and 40 px to tap on a phone (`after`), over the end of the last line shown.
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="absolute right-0 bottom-0 bg-card pl-1 leading-snug text-muted-foreground after:absolute after:-inset-x-1 after:-inset-y-2.5 after:content-[''] hover:text-foreground hover:underline"
        >
          …see more
        </button>
      )}
    </div>
  );
}

/**
 * A LinkedIn document: LinkedIn shows the PDF's pages one at a time under a bar with its title and page count. The
 * preview shows a page with a PDF mark, not the file itself: drawing a PDF's first page would take a PDF library, and
 * the browser's own viewer differs in every browser.
 */
function DocumentTile({ file, title }: { file?: PostPreviewMedia; title?: string }) {
  const pages = file?.pages;
  return (
    <div role="img" aria-label={`Document: ${title?.trim() || "no title"}`} className="relative aspect-[4/5] w-full bg-muted">
      <div className="absolute inset-x-0 top-0 flex items-center gap-1.5 bg-black/70 px-3 py-2 text-[12.5px] text-white">
        <span className="truncate font-semibold">{title?.trim() || "Untitled document"}</span>
        {pages ? (
          <span className="shrink-0 text-white/70">
            · {formatNumber(pages)} {pages === 1 ? "page" : "pages"}
          </span>
        ) : null}
      </div>
      <span className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-[12px] font-medium text-muted-foreground">
        <FileText className="size-8" />
        PDF
      </span>
    </div>
  );
}

/**
 * LinkedIn's feed: the text cut after three lines with "...see more", then one picture or video at its own shape,
 * several pictures laid out as Facebook's collage, or a document.
 */
function LinkedIn({ format, author, text, media, cover, title, likes, comments, className }: Shown) {
  const pdf = format === "document" || media[0]?.type === "document";
  return (
    <Frame className={cn("max-w-[400px]", className)}>
      <div className="flex gap-2.5 px-3 pt-3">
        <Avatar author={author} size={42} square />
        <div className="min-w-0 leading-tight">
          <div className="font-semibold">{author.name}</div>
          <div className="flex items-center gap-1 text-[12.5px] text-muted-foreground">
            Now · <Globe className="size-3" />
          </div>
        </div>
        <Ellipsis className="ml-auto size-4 text-muted-foreground" />
      </div>
      <SeeMore text={text} className="mx-3 my-2.5" />
      {pdf ? <DocumentTile file={media[0]} title={title} /> : media.length > 1 ? <Collage media={media} /> : media[0] && <Shaped file={media[0]} cover={cover} min={4 / 5} max={1.91} />}
      <div className="flex items-center justify-between px-3 py-2 text-[12.5px] text-muted-foreground">
        <span>👍❤️ {formatNumber(likes ?? 0)}</span>
        <span>{comments ?? 0} comments</span>
      </div>
      <div className="mx-3 flex justify-between border-t py-1.5 text-[13px] font-semibold text-muted-foreground [&_svg]:size-4 [&>span]:flex [&>span]:items-center [&>span]:gap-1.5">
        <span>
          <ThumbsUp /> Like
        </span>
        <span>
          <MessageCircle /> Comment
        </span>
        <span>
          <Repeat2 /> Repost
        </span>
        <span>
          <Send /> Send
        </span>
      </div>
    </Frame>
  );
}

function Facebook(props: Shown) {
  const { format, author, text, media, cover, likes, comments, className } = props;
  if (format === "reel" || format === "story") return <Upright {...props} />;
  return (
    <Frame className={cn("max-w-[400px]", className)}>
      <div className="flex items-center gap-2.5 px-3 pt-3">
        <Avatar author={author} size={38} />
        <div className="leading-tight">
          <div className="font-semibold">{author.name}</div>
          <div className="flex items-center gap-1 text-[12.5px] text-muted-foreground">
            Just now · <Globe className="size-3" />
          </div>
        </div>
        <Ellipsis className="ml-auto size-4 text-muted-foreground" />
      </div>
      <p className="mx-3 my-2.5 line-clamp-4 leading-snug break-words whitespace-pre-line">{text}</p>
      {media.length > 1 ? <Collage media={media} /> : media[0] && <Shaped file={media[0]} cover={cover} min={4 / 5} max={1.91} />}
      <div className="flex items-center justify-between px-3 py-2 text-[12.5px] text-muted-foreground">
        <span>👍 {formatNumber(likes ?? 0)}</span>
        <span>{comments ?? 0} comments</span>
      </div>
      <div className="mx-3 flex justify-around border-t py-1.5 text-[13px] font-semibold text-muted-foreground [&_svg]:size-4 [&>span]:flex [&>span]:items-center [&>span]:gap-1.5">
        <span>
          <ThumbsUp /> Like
        </span>
        <span>
          <MessageCircle /> Comment
        </span>
        <span>
          <Share2 /> Share
        </span>
      </div>
    </Frame>
  );
}

function Threads({ author, text, media, cover, likes, comments, chain = [], threads, className }: Shown) {
  const name = handleOf(author);
  const parts = chain.filter((p) => p.trim());
  /** One post of the thread: the first with its files, topic, poll and link card; a line down to the next. */
  const post = (body: string, first: boolean, last: boolean) => (
    <div className="flex gap-2.5">
      <div className="flex flex-col items-center">
        <Avatar author={author} size={34} />
        {!last && <span className="mt-1.5 w-0.5 flex-1 rounded-full bg-border" />}
      </div>
      <div className={cn("min-w-0 flex-1 space-y-2", !last && "pb-3")}>
        <div className="flex items-center gap-1.5">
          <span className="font-semibold">{name}</span>
          {first && threads?.topicTag && <span className="truncate text-muted-foreground">› {threads.topicTag}</span>}
          <span className="text-muted-foreground">now</span>
          <Ellipsis className="ml-auto size-4 text-muted-foreground" />
        </div>
        <p className="leading-snug break-words whitespace-pre-line">{body}</p>
        {first && (media.length > 1 ? <Strip media={media} /> : media[0] && <Shaped file={media[0]} cover={cover} min={3 / 4} max={1.91} className="rounded-xl border" />)}
        {first && threads?.poll && threads.poll.length > 0 && (
          <div className="space-y-1.5">
            {threads.poll.map((answer, i) => (
              <div key={i} className="rounded-full border px-3 py-1.5 text-[13px]">
                {answer}
              </div>
            ))}
          </div>
        )}
        {first && threads?.linkAttachment && media.length === 0 && (
          <div className="truncate rounded-xl border px-3 py-2 text-[13px] text-muted-foreground">{threads.linkAttachment.replace(/^https?:\/\//, "")}</div>
        )}
        <div className="flex items-center gap-4 text-[13px] text-muted-foreground [&_svg]:size-[18px] [&>span]:flex [&>span]:items-center [&>span]:gap-1">
          <span>
            <Heart /> {first && likes ? formatCompact(likes) : ""}
          </span>
          <span>
            <MessageCircle /> {first ? (comments ?? "") : ""}
          </span>
          <span>
            <Repeat2 />
          </span>
          <span>
            <Send />
          </span>
        </div>
      </div>
    </div>
  );
  return (
    <Frame className={cn("px-3 py-3", className)}>
      {post(text, true, parts.length === 0)}
      {parts.map((part, i) => (
        <div key={i}>{post(part, false, i === parts.length - 1)}</div>
      ))}
    </Frame>
  );
}

/**
 * Bluesky's feed: the name, the handle and the time on one line, the text, then one picture or video at its own shape,
 * or 2 to 4 pictures laid out together, and the reply, repost and like counts. A thread's posts follow, each a reply
 * under the one before. A handle without a domain shows as Bluesky's own, `name.bsky.social`.
 */
function Bluesky({ format, author, text, media, cover, likes, comments, chain = [], className }: Shown) {
  const handle = handleOf(author);
  const shownHandle = handle.includes(".") ? handle : `${handle}.bsky.social`;
  const files = filesShown("bluesky", format, media);
  const parts = chain.filter((p) => p.trim());
  const post = (body: string, first: boolean, last: boolean) => (
    <div className="flex gap-2.5">
      <div className="flex flex-col items-center">
        <Avatar author={author} size={40} />
        {!last && <span className="mt-1.5 w-0.5 flex-1 rounded-full bg-border" />}
      </div>
      <div className={cn("min-w-0 flex-1 space-y-1.5", !last && "pb-3")}>
        <div className="flex min-w-0 items-baseline gap-1 leading-tight">
          <span className="truncate font-semibold">{author.name}</span>
          <span className="truncate text-muted-foreground">@{shownHandle}</span>
          <span className="shrink-0 text-muted-foreground">· now</span>
        </div>
        <p className="leading-snug break-words whitespace-pre-line">{body}</p>
        {first && files.length > 0 && <Mosaic files={files} cover={cover} className="mt-2 rounded-xl border" />}
        <div className="flex items-center justify-between pt-1 pr-6 text-[13px] text-muted-foreground [&_svg]:size-[18px] [&>span]:flex [&>span]:items-center [&>span]:gap-1">
          <span>
            <MessageCircle /> {first && comments ? formatCompact(comments) : ""}
          </span>
          <span>
            <Repeat2 />
          </span>
          <span>
            <Heart /> {first && likes ? formatCompact(likes) : ""}
          </span>
          <span>
            <Ellipsis />
          </span>
        </div>
      </div>
    </div>
  );
  return (
    <Frame className={cn("max-w-[400px] px-3 py-3", className)}>
      {post(text, true, parts.length === 0)}
      {parts.map((part, i) => (
        <div key={i}>{post(part, false, i === parts.length - 1)}</div>
      ))}
    </Frame>
  );
}

/**
 * A message in a Telegram channel: the channel's bar, then the message as a bubble on the chat's wallpaper, its files on
 * top (an album laid out together), the text, and the views and the time in the corner.
 */
function Telegram({ format, author, text, media, cover, telegram, className }: Shown) {
  const files = filesShown("telegram", format, media);
  const subscribers = telegram?.subscribers;
  const views = telegram?.views;
  return (
    <Frame className={cn("max-w-[380px]", className)}>
      <div className="flex items-center gap-2.5 border-b px-3 py-2">
        <Avatar author={author} size={36} />
        <div className="min-w-0 leading-tight">
          <div className="truncate font-semibold">{author.name}</div>
          <div className="text-[12.5px] text-muted-foreground">{subscribers === undefined ? "channel" : `${formatNumber(subscribers)} ${subscribers === 1 ? "subscriber" : "subscribers"}`}</div>
        </div>
        <Ellipsis className="ml-auto size-4 text-muted-foreground" />
      </div>
      <div className="bg-[#cfdcb8] px-3 py-4 dark:bg-[#0e1621]">
        <div className="max-w-[88%] overflow-hidden rounded-2xl rounded-bl-sm bg-white text-black shadow-sm dark:bg-[#182533] dark:text-white">
          {files.length > 0 && <Mosaic files={files} cover={cover} />}
          <div className="px-3 pt-1.5 pb-1.5">
            {text && <p className="leading-snug break-words whitespace-pre-line">{text}</p>}
            <div className="flex items-center justify-end gap-1 text-[11.5px] text-black/45 dark:text-white/50">
              {views !== undefined && (
                <>
                  <Eye className="size-3.5" />
                  {formatCompact(views)}
                </>
              )}
              <span className="ml-1">now</span>
            </div>
          </div>
        </div>
      </div>
    </Frame>
  );
}

/**
 * A Discord message as its channel shows it: the server and the channel in the bar, then the message under its sender,
 * the server's name and picture as Rizamo sends it, with Discord's APP tag, the text, and its files laid out together.
 * With a title it is a forum or media channel's post: its title and tags above the message.
 */
function Discord({ format, author, text, media, cover, discord, className }: Shown) {
  const files = filesShown("discord", format, media);
  const title = discord?.title?.trim();
  const tags = (discord?.tags ?? []).map((t) => t.trim()).filter(Boolean);
  const channel = discord?.channel?.trim().replace(/^#/, "") || (title ? "forum" : "general");
  return (
    <Frame className={cn("max-w-[420px]", className)}>
      <div className="flex min-w-0 items-center gap-1.5 border-b px-3 py-2 text-[13px]">
        <Avatar author={author} size={20} square />
        <span className="truncate font-semibold">{author.name}</span>
        <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
        {title ? <MessagesSquare className="size-4 shrink-0 text-muted-foreground" /> : <Hash className="size-4 shrink-0 text-muted-foreground" />}
        <span className="truncate font-semibold">{channel}</span>
      </div>
      {title && (
        <div className="space-y-2 px-4 pt-3">
          <div className="text-lg leading-snug font-bold break-words">{title}</div>
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {tags.map((tag, i) => (
                <span key={i} className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="flex gap-3 px-4 py-3">
        <Avatar author={author} size={40} />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex min-w-0 items-center gap-1.5 leading-tight">
            <span className="truncate font-semibold">{author.name}</span>
            <span className="shrink-0 rounded-sm bg-[#5865f2] px-1 py-px text-[10px] leading-tight font-semibold text-white">APP</span>
            <span className="shrink-0 text-xs text-muted-foreground">Today</span>
          </div>
          {text && <p className="leading-snug break-words whitespace-pre-line">{text}</p>}
          {files.length > 0 && <Mosaic files={files} cover={cover} min={1 / 2} max={2} className="mt-1.5 rounded-lg" />}
        </div>
      </div>
    </Frame>
  );
}

function Pinterest({ author, text, media, cover, className }: Shown) {
  const title = text.split(/(?<=[.!?:])\s/)[0];
  return (
    <div className={cn("mx-auto w-full max-w-[260px] space-y-2 text-sm text-foreground", className)}>
      <div className="relative overflow-hidden rounded-3xl">
        <Media file={media[0]} cover={cover} className="aspect-[2/3]" />
        <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-[#e60023] px-3.5 py-2 text-sm font-semibold text-white">Save</span>
      </div>
      <div className="px-1">
        <div className="line-clamp-2 leading-snug font-semibold break-words">{title}</div>
        <div className="mt-1.5 flex items-center gap-2 text-[13px] text-muted-foreground">
          <Avatar author={author} size={22} />
          {author.name}
        </div>
      </div>
    </div>
  );
}

/** YouTube's red play button, over a regular video's thumbnail. */
const YOUTUBE_PLAY = (
  <span className="flex h-10 w-14 items-center justify-center rounded-xl bg-[#ff0033]/90">
    <Play className="size-5 fill-white text-white" />
  </span>
);

function YouTube({ format, author, text, media, cover, title: given, className }: Shown) {
  // As the upload sends it: the title given, else the text's first line, without < or >, at most 100 characters.
  const title = [...(given?.trim() || text.split("\n").find((l) => l.trim())?.trim() || "").replace(/[<>]/g, "")].slice(0, 100).join("");
  const file = media[0];
  if (format === "short") {
    return (
      <Frame className={cn("max-w-[260px] border-0 bg-transparent shadow-none", className)}>
        <div className="relative overflow-hidden rounded-xl">
          <Media file={file} cover={cover} className="aspect-[9/16]" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 space-y-1.5 bg-gradient-to-t from-black/70 to-transparent p-3 text-white">
            <div className="flex items-center gap-2 text-[13px] font-medium">
              <Avatar author={author} size={24} />
              {author.name}
            </div>
            <div className="line-clamp-2 text-[13px] leading-snug break-words">{title}</div>
          </div>
        </div>
      </Frame>
    );
  }
  return (
    <Frame className={cn("max-w-[400px] border-0 bg-transparent shadow-none", className)}>
      {file?.url && file.type === "video" ? (
        <Video src={file.url} cover={cover} fit="contain" play={YOUTUBE_PLAY} className="aspect-video w-full rounded-xl" />
      ) : (
        <Media file={file} className="aspect-video rounded-xl" />
      )}
      <div className="flex gap-2.5 px-1 pt-3">
        <Avatar author={author} size={34} />
        <div className="min-w-0">
          <div className="line-clamp-2 leading-snug font-semibold break-words">{title}</div>
          <div className="mt-0.5 text-[13px] text-muted-foreground">{author.name} · just now</div>
        </div>
      </div>
    </Frame>
  );
}

/** Google Business Profile's kinds of post: an update, an event, an offer. */
const GOOGLE_KIND: Partial<Record<PostFormat, string>> = { feed: "Update", event: "Event", offer: "Offer" };

/**
 * A post on a Business Profile: an update with its button, if it has one; an event with its title and dates; an offer
 * with its title, dates, coupon code and Google's own View offer button. Google shows one photo, 4:3.
 */
function Google({ author, text, media, cover, format, google, className }: Shown) {
  const dated = format === "event" || format === "offer";
  const button = format === "offer" ? "View offer" : google?.button;
  return (
    <Frame className={cn("max-w-[380px]", className)}>
      <div className="flex items-center gap-2.5 px-3 pt-3">
        {author.avatarUrl ? <Avatar author={author} size={32} /> : <NetworkIcon network="google" size={18} />}
        <div className="leading-tight">
          <div className="font-semibold">{google?.name || author.name}</div>
          <div className="text-[12.5px] text-muted-foreground">{GOOGLE_KIND[format] ?? "Update"} · Just now</div>
        </div>
      </div>
      <Media file={media[0]} cover={cover} className="mt-3 aspect-[4/3]" />
      {dated && (
        <div className="mx-3 mt-3 leading-snug">
          <div className="text-[15px] font-semibold break-words">{google?.title || (format === "offer" ? "Offer title" : "Event title")}</div>
          {google?.when && <div className="mt-0.5 text-[12.5px] text-muted-foreground">{google.when}</div>}
        </div>
      )}
      {text && <p className="mx-3 mt-3 line-clamp-4 leading-snug break-words whitespace-pre-line">{text}</p>}
      {format === "offer" && google?.coupon && (
        <div className="mx-3 mt-3 rounded-md border border-dashed px-3 py-2 text-center text-[13px]">
          <div className="text-muted-foreground">Coupon code</div>
          <div className="font-semibold tracking-wide">{google.coupon}</div>
        </div>
      )}
      {format === "offer" && google?.terms && <p className="mx-3 mt-2 line-clamp-2 text-[12px] leading-snug break-words text-muted-foreground">{google.terms}</p>}
      <div className="px-3 pt-3 pb-3.5">
        {button && (
          <span className="inline-flex rounded-full border border-[#1a73e8]/40 px-3.5 py-1.5 text-[13.5px] font-medium text-[#1a73e8] dark:border-[#8ab4f8]/50 dark:text-[#8ab4f8]">
            {button}
          </span>
        )}
      </div>
    </Frame>
  );
}
