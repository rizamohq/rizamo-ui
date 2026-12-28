import { describe, expect, it } from "vitest";
import { charLimit, filesShown, LIVE_NETWORKS, NETWORKS, suggestFormat, textLength, xTextLength } from "../registry/rizamo/lib/rizamo/networks";

// The counts each network makes, with the same cases Rizamo's own rules check (packages/facts in Rizamo).

describe("networks", () => {
  it("lists every live network in Rizamo's order, Pinterest still coming", () => {
    expect(LIVE_NETWORKS).toEqual(["instagram", "facebook", "tiktok", "threads", "linkedin", "youtube", "google", "x", "bluesky", "telegram", "discord"]);
    expect(NETWORKS.find((n) => n.key === "pinterest")?.live).toBe(false);
  });

  it("counts Bluesky in graphemes", () => {
    expect(textLength("bluesky", "hi 👨‍👩‍👧")).toBe(4);
    expect(charLimit("bluesky", "feed")).toBe(300);
  });

  it("counts Telegram and Discord in UTF-16 units", () => {
    expect(textLength("discord", "hi 😀")).toBe(5);
    expect(textLength("telegram", "hi 😀")).toBe(5);
    expect(charLimit("discord", "feed", 3)).toBe(2000);
  });

  it("gives Telegram a shorter caption under files", () => {
    expect(charLimit("telegram", "feed")).toBe(4096);
    expect(charLimit("telegram", "feed", 1)).toBe(1024);
  });

  it("weighs X's characters: a link 23, an emoji 2, CJK 2", () => {
    expect(xTextLength("hello")).toBe(5);
    expect(xTextLength("see https://rizamo.com/pricing/plans")).toBe(4 + 23);
    expect(xTextLength("rizamo.com")).toBe(23);
    expect(xTextLength("😀")).toBe(2);
    expect(xTextLength("日本")).toBe(4);
    expect(textLength("x", "hi 😀")).toBe(5);
  });

  it("shows the files each network takes", () => {
    const image = { type: "image" as const };
    const video = { type: "video" as const };
    expect(filesShown("bluesky", "feed", [image, image, image, image, image])).toHaveLength(4);
    expect(filesShown("bluesky", "feed", [video, image])).toEqual([video]);
    expect(filesShown("instagram", "carousel", Array.from({ length: 22 }, () => image))).toHaveLength(20);
    expect(filesShown("telegram", "feed", Array.from({ length: 12 }, () => image))).toHaveLength(10);
    expect(filesShown("discord", "feed", [image, video, image])).toEqual([image, video, image]);
  });

  it("makes a feed post of any files on the networks with one format", () => {
    for (const network of ["bluesky", "telegram", "discord"] as const) {
      expect(suggestFormat(network, [])).toBe("feed");
      expect(suggestFormat(network, [{ type: "video" }])).toBe("feed");
      expect(suggestFormat(network, [{ type: "image" }, { type: "image" }])).toBe("feed");
    }
  });
});
