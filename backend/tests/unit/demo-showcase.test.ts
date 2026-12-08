/**
 * Which demo store the public shop directory may list (lib/demo.ts showcaseSlugFrom; owner's decision
 * 2026-12-08): the showcase store by default, none when switched off, and never a real shop.
 */
import { DEFAULT_SHOWCASE_SLUG, isDemoSlug, showcaseSlugFrom } from "../../src/lib/demo";

describe("the directory's showcase demo store", () => {
  it("is the video showcase store when nothing is set", () => {
    expect(showcaseSlugFrom(undefined)).toBe("demo-scout-video-showcase");
    expect(DEFAULT_SHOWCASE_SLUG).toBe("demo-scout-video-showcase");
    expect(isDemoSlug(DEFAULT_SHOWCASE_SLUG)).toBe(true);
  });

  it("can be switched off", () => {
    expect(showcaseSlugFrom("")).toBeNull();
    expect(showcaseSlugFrom("  ")).toBeNull();
    expect(showcaseSlugFrom("off")).toBeNull();
    expect(showcaseSlugFrom("OFF")).toBeNull();
  });

  it("can name another demo store", () => {
    expect(showcaseSlugFrom(" demo-scout-karachi-kitchen ")).toBe("demo-scout-karachi-kitchen");
  });

  it("can never name a real shop, so a real shop is never shown as a demo", () => {
    expect(showcaseSlugFrom("shazam")).toBeNull();
    expect(showcaseSlugFrom("my-demo-shop")).toBeNull();
  });
});
