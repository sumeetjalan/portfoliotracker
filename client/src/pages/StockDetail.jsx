import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, errMsg } from '../api.js';
import { num, pct, FLAG_TEXT } from '../fmt.js';
import SourceBanner from '../components/SourceBanner.jsx';

const CARDS = [['pe', 'PE', num], ['pb', 'P/B', num], ['roe', 'ROE', pct], ['roce', 'ROCE', pct], ['revGrowth', 'Revenue growth', pct], ['margin', 'Profit margin', pct]];

export default function StockDetail() {
  const { symbol } = useParams();
  const metrics = useQuery({ queryKey: ['stock', symbol, 'metrics'], queryFn: async () => (await api.get(`/stocks/${symbol}/metrics`)).data });
  const news = useQuery({ queryKey: ['stock', symbol, 'news'], queryFn: async () => (await api.get(`/stocks/${symbol}/news`)).data });

  if (metrics.isLoading) return <p>Loading…</p>;
  if (metrics.isError) return <><Link to="/">← Back</Link><p className="error">{errMsg(metrics.error)}</p></>;
  const { latest, financials, source } = metrics.data;
  const chart = [...financials].reverse().map((f) => ({ period: f.period, Revenue: f.revenue, 'Net profit': f.netProfit }));

  return (
    <>
      <Link to="/">← Portfolio</Link>
      <h2>{symbol}</h2>
      <SourceBanner source={source} />
      {!latest ? <p className="muted">No metrics yet for this stock.</p> : (
        <>
          <div className="cards">
            {CARDS.map(([k, label, f]) => <div className="card stat" key={k}><span className="muted">{label}</span><b>{f(latest[k])}</b></div>)}
          </div>
          <p className="muted">Price ₹{num(latest.price)} · as of {new Date(latest.asOf).toLocaleString()}</p>
          {latest.flags?.length > 0 && <ul className="muted">{latest.flags.map((f) => <li key={f}>{FLAG_TEXT[f] ?? f}</li>)}</ul>}
        </>
      )}
      {chart.length > 0 && (
        <div className="card">
          <h3>Revenue and net profit (₹ crore)</h3>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={chart}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="period" /><YAxis /><Tooltip /><Legend />
              <Bar dataKey="Revenue" fill="#4f6df5" /><Bar dataKey="Net profit" fill="#2a9d8f" /></BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <h3>News</h3>
      {news.isLoading && <p>Loading…</p>}
      {news.data?.items.length === 0 && <p className="muted">No news yet.</p>}
      <ul className="news">
        {news.data?.items.map((n) => (
          <li key={n.hash}><a href={n.url} target="_blank" rel="noreferrer noopener">{n.title}</a><span className="muted"> — {n.source}, {new Date(n.publishedAt).toLocaleString()}</span></li>
        ))}
      </ul>
    </>
  );
}
