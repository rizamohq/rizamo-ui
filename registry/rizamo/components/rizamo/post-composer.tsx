"use client";

import { ArrowLeft, ArrowRight, FileText, ImagePlus, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { NetworkIcon } from "@/components/rizamo/network-icon";
import { PostPreview, type PostPreviewAuthor, type PostPreviewMedia } from "@/components/rizamo/post-preview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  charLimit,
  FORMATS_BY_NETWORK,
  formatName,
  formatNumber,
  LIVE_NETWORKS,
  type MediaKind,
  type Network,
  networkName,
  networkShortName,
  type PostFormat,
  suggestFormat,
  textLength,
} from "@/lib/rizamo/networks";
import { cn } from "@/lib/utils";

// A post composer: the text with each network's character count, the networks it goes to, its files, and a live
// preview of each network. It only holds the draft: `onSubmit` gets it to save or publish, for example with the
// @rizamo/publish-action server action.

/** A file in the draft. `file` is the picked file itself, for an upload; links from the web have none. */
export type ComposerMedia = PostPreviewMedia & { id: string; name?: string; file?: File };

export type ComposerDraft = {
  text: string;
  /** The networks it goes to, in the order they were picked. */
  networks: Network[];
  /** Each picked network's format: the one picked, or the one its files suggest. */
  formats: Partial<Record<Network, PostFormat>>;
  media: ComposerMedia[];
};

export type PostComposerProps = {
  /** Whose post it is: the name and picture the previews show. */
  author: PostPreviewAuthor;
  /** The networks to offer. The ones Rizamo publishes to today when left out. */
  networks?: readonly Network[];
  /** Where the draft starts. */
  defaultDraft?: Partial<ComposerDraft>;
  /** Every change to the draft. */
  onChange?: (draft: ComposerDraft) => void;
  /** Shows the submit button. A thrown error shows its message under it. */
  onSubmit?: (draft: ComposerDraft) => void | Promise<void>;
  submitLabel?: string;
  placeholder?: string;
  className?: string;
};

let counter = 0;
const newId = () => `media-${Date.now().toString(36)}-${(counter++).toString(36)}`;

/** A file's kind from its type: video, PDF, or else an image. */
const kindOfType = (type: string): MediaKind => (type.startsWith("video/") ? "video" : type === "application/pdf" ? "document" : "image");

/** A link's kind from its ending: .mp4, .mov, .m4v or .webm is a video, .pdf a document, anything else an image. */
const kindOfLink = (url: string): MediaKind => (/\.(mp4|mov|m4v|webm)([?#]|$)/i.test(url) ? "video" : /\.pdf([?#]|$)/i.test(url) ? "document" : "image");

function isWebAddress(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function PostComposer({
  author,
  networks: offered = LIVE_NETWORKS,
  defaultDraft,
  onChange,
  onSubmit,
  submitLabel = "Save draft",
  placeholder = "What do you want to say?",
  className,
}: PostComposerProps) {
  const [text, setText] = useState(defaultDraft?.text ?? "");
  const [networks, setNetworks] = useState<Network[]>(() => (defaultDraft?.networks ?? offered.slice(0, 1)).filter((n) => offered.includes(n)));
  const [picked, setPicked] = useState<Partial<Record<Network, PostFormat>>>(defaultDraft?.formats ?? {});
  const [media, setMedia] = useState<ComposerMedia[]>(defaultDraft?.media ?? []);
  const [shown, setShown] = useState<Network | null>(null);
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  /** Object URLs this composer made, given back to the browser when their file leaves or the composer goes. */
  const madeUrls = useRef(new Set<string>());
  const id = useId();

  const formats = useMemo(() => {
    const out: Partial<Record<Network, PostFormat>> = {};
    for (const n of networks) {
      const choice = picked[n];
      out[n] = choice && FORMATS_BY_NETWORK[n].includes(choice) ? choice : suggestFormat(n, media);
    }
    return out;
  }, [networks, picked, media]);

  const draft = useMemo<ComposerDraft>(() => ({ text, networks, formats, media }), [text, networks, formats, media]);

  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  useEffect(() => {
    onChangeRef.current?.(draft);
  }, [draft]);

  useEffect(() => {
    const urls = madeUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const active = shown && networks.includes(shown) ? shown : (networks[0] ?? null);
  // Telegram takes a shorter text under files (a caption): the limit counts the files that go, PDFs only to LinkedIn.
  const fileCount = (n: Network) => media.filter((m) => n === "linkedin" || m.type !== "document").length;
  const counts = networks.map((n) => ({ network: n, length: textLength(n, text), limit: charLimit(n, formats[n] ?? "feed", fileCount(n)) }));
  const over = counts.filter((c) => c.length > c.limit);
  const empty = !text.trim() && media.length === 0;

  const toggle = (n: Network) => setNetworks((was) => (was.includes(n) ? was.filter((x) => x !== n) : [...was, n]));

  const addFiles = (files: FileList | null) => {
    if (!files?.length) return;
    const added = Array.from(files).map((file) => {
      const url = URL.createObjectURL(file);
      madeUrls.current.add(url);
      return { id: newId(), type: kindOfType(file.type), url, name: file.name, file } satisfies ComposerMedia;
    });
    setMedia((was) => [...was, ...added]);
  };

  const addLink = () => {
    const value = link.trim();
    if (!isWebAddress(value)) {
      setLinkError("Paste a link that starts with https://");
      return;
    }
    setMedia((was) => [...was, { id: newId(), type: kindOfLink(value), url: value, name: value.split(/[?#]/)[0]!.split("/").pop() || value }]);
    setLink("");
    setLinkError(null);
  };

  const remove = (target: ComposerMedia) => {
    if (target.url && madeUrls.current.delete(target.url)) URL.revokeObjectURL(target.url);
    setMedia((was) => was.filter((m) => m.id !== target.id));
  };

  const move = (from: number, step: -1 | 1) =>
    setMedia((was) => {
      const to = from + step;
      if (to < 0 || to >= was.length) return was;
      const next = [...was];
      [next[from], next[to]] = [next[to]!, next[from]!];
      return next;
    });

  const submit = async () => {
    if (!onSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(draft);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Something went wrong. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={cn("@container w-full", className)}>
      <div className="grid gap-6 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
        <div className="min-w-0 space-y-5">
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">Post to</legend>
            <div className="flex flex-wrap gap-2">
              {offered.map((n) => {
                const on = networks.includes(n);
                return (
                  <Button key={n} type="button" size="sm" variant={on ? "default" : "outline"} aria-pressed={on} onClick={() => toggle(n)}>
                    <NetworkIcon network={n} size={16} decorative />
                    {networkShortName(n)}
                  </Button>
                );
              })}
            </div>
          </fieldset>

          <div className="space-y-2">
            <label htmlFor={`${id}-text`} className="text-sm font-medium">
              Text
            </label>
            <Textarea
              id={`${id}-text`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={placeholder}
              rows={6}
              aria-describedby={`${id}-counts`}
              aria-invalid={over.length > 0 || undefined}
              className="min-h-32 resize-y"
            />
            <ul id={`${id}-counts`} className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
              {counts.map(({ network, length, limit }) => (
                <li key={network} className={cn("flex items-center gap-1.5", length > limit ? "font-medium text-destructive" : "text-muted-foreground")}>
                  <NetworkIcon network={network} size={12} decorative />
                  <span className="sr-only">{networkName(network)}:</span>
                  {formatNumber(length)} / {formatNumber(limit)}
                  <span className="sr-only">{length > limit ? " characters, too long" : " characters"}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium">Media</span>
              {media.length > 0 && (
                <span className="text-xs text-muted-foreground">
                  {media.length} {media.length === 1 ? "file" : "files"}
                </span>
              )}
            </div>
            {media.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {media.map((m, i) => (
                  <li key={m.id} className="group relative size-20 overflow-hidden rounded-md border bg-muted">
                    {m.type === "image" && m.url ? (
                      <img src={m.url} alt={m.name ?? ""} className="size-full object-cover" />
                    ) : m.type === "video" && m.url ? (
                      <video src={m.url} muted playsInline preload="metadata" aria-label={m.name} className="size-full object-cover" />
                    ) : (
                      <span className="flex size-full flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground">
                        <FileText className="size-5" />
                        PDF
                      </span>
                    )}
                    <Button
                      type="button"
                      size="icon"
                      variant="secondary"
                      aria-label={`Remove ${m.name ?? `file ${i + 1}`}`}
                      onClick={() => remove(m)}
                      className="absolute top-1 right-1 size-6 rounded-full opacity-90"
                    >
                      <X className="size-3.5" />
                    </Button>
                    {media.length > 1 && (
                      <div className="absolute inset-x-1 bottom-1 flex justify-between opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
                        <Button type="button" size="icon" variant="secondary" aria-label={`Move ${m.name ?? `file ${i + 1}`} earlier`} disabled={i === 0} onClick={() => move(i, -1)} className="size-6 rounded-full">
                          <ArrowLeft className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="secondary"
                          aria-label={`Move ${m.name ?? `file ${i + 1}`} later`}
                          disabled={i === media.length - 1}
                          onClick={() => move(i, 1)}
                          className="size-6 rounded-full"
                        >
                          <ArrowRight className="size-3.5" />
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-start gap-2">
              <input
                ref={fileInput}
                type="file"
                multiple
                accept="image/*,video/*,application/pdf"
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <Button type="button" size="sm" variant="outline" onClick={() => fileInput.current?.click()}>
                <ImagePlus />
                Add files
              </Button>
              <div className="flex min-w-56 flex-1 gap-2">
                <Input
                  type="url"
                  inputMode="url"
                  value={link}
                  onChange={(e) => {
                    setLink(e.target.value);
                    setLinkError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    addLink();
                  }}
                  placeholder="Or paste an image or video link"
                  aria-label="Image or video link"
                  aria-invalid={linkError ? true : undefined}
                  aria-describedby={linkError ? `${id}-link-error` : undefined}
                  className="h-8"
                />
                <Button type="button" size="sm" variant="outline" onClick={addLink} disabled={!link.trim()}>
                  Add
                </Button>
              </div>
            </div>
            {linkError && (
              <p id={`${id}-link-error`} className="text-xs text-destructive">
                {linkError}
              </p>
            )}
          </div>

          {onSubmit && (
            <div className="space-y-2">
              <Button type="button" onClick={submit} disabled={submitting || networks.length === 0 || over.length > 0 || empty}>
                {submitting ? "Saving..." : submitLabel}
              </Button>
              {over.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Too long for {over.map((c) => networkName(c.network)).join(", ")}.
                </p>
              )}
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-3">
          {active ? (
            <>
              <div role="tablist" aria-label="Preview" className="flex flex-wrap gap-1">
                {networks.map((n) => (
                  <Button
                    key={n}
                    type="button"
                    role="tab"
                    id={`${id}-tab-${n}`}
                    aria-selected={n === active}
                    aria-controls={`${id}-panel`}
                    size="sm"
                    variant={n === active ? "secondary" : "ghost"}
                    onClick={() => setShown(n)}
                  >
                    <NetworkIcon network={n} size={16} decorative />
                    <span className={cn(networks.length > 3 && "sr-only")}>{networkShortName(n)}</span>
                  </Button>
                ))}
              </div>
              {FORMATS_BY_NETWORK[active].length > 1 && (
                <div role="group" aria-label={`${networkName(active)} format`} className="flex flex-wrap gap-1">
                  {FORMATS_BY_NETWORK[active].map((f) => (
                    <Button
                      key={f}
                      type="button"
                      aria-pressed={formats[active] === f}
                      size="sm"
                      variant={formats[active] === f ? "outline" : "ghost"}
                      onClick={() => setPicked((was) => ({ ...was, [active]: f }))}
                      className="h-7 px-2.5 text-xs"
                    >
                      {formatName(active, f)}
                    </Button>
                  ))}
                </div>
              )}
              <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${active}`}>
                <PostPreview network={active} format={formats[active]} author={author} text={text} media={media} />
              </div>
            </>
          ) : (
            <div className="flex min-h-48 items-center justify-center rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
              Pick a network to see its preview.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
