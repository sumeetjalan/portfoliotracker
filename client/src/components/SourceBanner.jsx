export default function SourceBanner({ source }) {
  if (source === 'sample') return <p className="banner">Showing illustrative <b>sample data</b>, not real prices or filings. Switch to Live in the header when available.</p>;
  if (source === 'live') return <p className="banner live">Showing <b>live data</b> from NSE/BSE sources. Missing values are shown as “–”.</p>;
  return null;
}
