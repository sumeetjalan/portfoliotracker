import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseRss, filterRelevant } from '../src/providers/rssNews.js';

const xml = readFileSync(new URL('./fixtures/news.xml', import.meta.url), 'utf8');

describe('rss news', () => {
  it('parses items with stable hashes', () => {
    const items = parseRss(xml);
    expect(items).toHaveLength(4);
    expect(items[0].source).toBe('Mint');
    expect(items[0].hash).toBe(parseRss(xml)[0].hash);
    expect(parseRss('<rss><channel></channel></rss>')).toEqual([]);
  });

  it('keeps only whole-word company or ticker matches', () => {
    const titles = filterRelevant(parseRss(xml), { symbol: 'INFY', name: 'Infosys Ltd' }).map((n) => n.title);
    expect(titles).toEqual(['Infosys Ltd raises FY guidance - Mint', 'INFY shares slip on weak deal wins']);
  });
});
