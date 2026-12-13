import { XMLParser } from 'fast-xml-parser';
import { createHash } from 'node:crypto';
import { fetchText } from '../utils/http.js';

const parser = new XMLParser({ ignoreAttributes: false });
const toArray = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const text = (v) => (typeof v === 'object' && v !== null ? v['#text'] ?? '' : String(v ?? ''));

export const newsHash = (url, title) => createHash('sha1').update(`${url}|${title}`).digest('hex');

export function parseRss(xml) {
  const doc = parser.parse(xml);
  return toArray(doc?.rss?.channel?.item)
    .map((it) => {
      const title = text(it.title).trim();
      const url = text(it.link).trim();
      const published = new Date(text(it.pubDate));
      return {
        title,
        url,
        source: text(it.source).trim() || 'Google News',
        publishedAt: Number.isNaN(published.getTime()) ? new Date() : published,
        hash: newsHash(url, title),
      };
    })
    .filter((n) => n.title && n.url);
}

/** Keeps items that actually mention the company name or ticker as a whole word. */
export function filterRelevant(items, { symbol, name }) {
  const first = name.replace(/\b(ltd|limited|inc|corp)\b\.?/gi, '').trim();
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`\\b(${esc(first)}|${esc(symbol)})\\b`, 'i');
  return items.filter((n) => re.test(n.title));
}

export const rssNewsProvider = {
  name: 'google-news-rss',
  async getNews({ symbol, name }) {
    const q = encodeURIComponent(`"${name.replace(/\b(ltd|limited)\b\.?/gi, '').trim()}" stock`);
    const xml = await fetchText(`https://news.google.com/rss/search?q=${q}&hl=en-IN&gl=IN&ceid=IN:en`);
    return filterRelevant(parseRss(xml), { symbol, name });
  },
};
