import { describe, expect, it } from "vitest";
import { cached, parseRss } from "../src/signals.js";

describe("parseRss", () => {
  it("extracts headlines, strips the trailing source, decodes entities", () => {
    const xml = `<rss><channel>
      <item><title><![CDATA[Tesla &amp; SpaceX update - Reuters]]></title><link>https://x.test/a</link>
        <pubDate>Mon, 14 Dec 2026 10:00:00 GMT</pubDate><source url="https://reuters.com">Reuters</source></item>
      <item><title>Second story - BBC</title><link>https://x.test/b</link>
        <pubDate>Mon, 14 Dec 2026 09:00:00 GMT</pubDate><source url="https://bbc.co.uk">BBC</source></item>
    </channel></rss>`;
    const out = parseRss(xml, 10);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({ title: "Tesla & SpaceX update", source: "Reuters", url: "https://x.test/a", publishedAt: "2026-12-14T10:00:00.000Z" });
    expect(out[1]!.title).toBe("Second story");
  });

  it("respects the limit", () => {
    const item = "<item><title>T</title><link>L</link><pubDate>Mon, 14 Dec 2026 10:00:00 GMT</pubDate></item>";
    expect(parseRss(`<rss>${item.repeat(5)}</rss>`, 3)).toHaveLength(3);
  });
});

describe("cached", () => {
  it("de-duplicates concurrent loads and serves from cache", async () => {
    let calls = 0;
    const load = async () => { calls++; return 42; };
    const [a, b] = await Promise.all([cached("k1", 1000, load), cached("k1", 1000, load)]);
    expect([a, b, calls]).toEqual([42, 42, 1]);
    expect(await cached("k1", 1000, load)).toBe(42);
    expect(calls).toBe(1);
  });

  it("does not cache failures", async () => {
    let calls = 0;
    const bad = async () => { calls++; throw new Error("boom"); };
    await expect(cached("k2", 1000, bad)).rejects.toThrow("boom");
    await expect(cached("k2", 1000, bad)).rejects.toThrow("boom");
    expect(calls).toBe(2);
  });
});
