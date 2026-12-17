import { describe, expect, it } from "vitest";
import { cached, parseRss, sentiment , headlineImage, parsePriceHistory } from "../src/signals.js";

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
    expect(out[0]).toMatchObject({ title: "Tesla & SpaceX update", source: "Reuters", url: "https://x.test/a", publishedAt: "2026-12-14T10:00:00.000Z", call: "watch" });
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

describe("sentiment", () => {
  it("reads bullish headlines as calls", () => {
    expect(sentiment("Tesla shares climb as robotaxi expansion widens").call).toBe("call");
  });
  it("reads bearish headlines as puts", () => {
    expect(sentiment("Nvidia probe widens as alleged smuggler charged").call).toBe("put");
  });
  it("leaves neutral headlines as watch", () => {
    expect(sentiment("Who will represent Pakistan in Beast Games?").call).toBe("watch");
  });
});

import { parseBingRss, parseYouTubeFeed } from "../src/signals.js";
const BING_XML = `<rss><channel><item><title>Elon Musk&apos;s data centre &amp; the wall</title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=https%3a%2f%2fwww.msn.com%2fen-us%2fnews%2fother%2fx&amp;c=1</link><description>The six-story wall is meant to blunt noise.</description><pubDate>Wed, 16 Dec 2026 03:57:00 GMT</pubDate><News:Source>The Wall Street Journal on MSN</News:Source><News:Image>http://www.bing.com/th?id=ONUT.abc&amp;pid=News</News:Image></item></channel></rss>`;
describe("parseBingRss", () => {
  it("extracts the publisher link, image, source and summary", () => {
    const [h] = parseBingRss(BING_XML, 5);
    expect(h!.title).toBe("Elon Musk's data centre & the wall");
    expect(h!.url).toBe("https://www.msn.com/en-us/news/other/x");
    expect(h!.domain).toBe("msn.com");
    expect(h!.source).toBe("The Wall Street Journal");
    expect(h!.image).toBe("https://www.bing.com/th?id=ONUT.abc&pid=News&w=640&h=360&c=14");
    expect(h!.summary).toMatch(/six-story/);
  });
});

describe("parseYouTubeFeed", () => {
  const xml = `<feed><author><name>Bloomberg Television</name></author>
  <entry><yt:videoId>abc123</yt:videoId><title>Tesla &amp; SpaceX: Musk's big week</title><link rel="alternate" href="https://www.youtube.com/watch?v=abc123"/><published>2026-12-16T15:00:00+00:00</published><media:statistics views="1200"/></entry>
  <entry><yt:videoId>short1</yt:videoId><title>A short</title><link rel="alternate" href="https://www.youtube.com/shorts/short1"/><published>2026-12-16T14:00:00+00:00</published></entry>
  </feed>`;
  it("reads videos, decodes titles and skips shorts", () => {
    const v = parseYouTubeFeed(xml);
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ id: "abc123", title: "Tesla & SpaceX: Musk's big week", channel: "Bloomberg Television", views: 1200, thumb: "https://i.ytimg.com/vi/abc123/hqdefault.jpg" });
  });
});


describe("headlineImage", () => {
  it("builds a 16:9 Bing image-search thumbnail from the headline", () => {
    const u = new URL(headlineImage("Tesla's ‘Cybercab’ — big news: robots | Reuters"));
    expect(u.hostname).toBe("tse1.mm.bing.net");
    expect(u.searchParams.get("q")).toBe("Tesla s Cybercab big news robots Reuters");
    expect(u.searchParams.get("w")).toBe("640");
    expect(u.searchParams.get("h")).toBe("360");
  });
});

describe("parsePriceHistory", () => {
  it("keeps finite points and rounds prices", () => {
    expect(parsePriceHistory({ data: [{ timestamp: 1, price: 0.12345 }, { timestamp: 2, price: Number.NaN }, { timestamp: 3, price: 0.5 }] })).toEqual([[1, 0.123], [3, 0.5]]);
    expect(parsePriceHistory({})).toEqual([]);
  });
});
