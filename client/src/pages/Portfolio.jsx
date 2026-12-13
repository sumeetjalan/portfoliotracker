import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errMsg } from '../api.js';
import { num, pct } from '../fmt.js';
import AddHolding from '../components/AddHolding.jsx';
import SourceBanner from '../components/SourceBanner.jsx';

export default function Portfolio() {
  const qc = useQueryClient();
  const [sort, setSort] = useState({ key: 'symbol', dir: 1 });
  const holdings = useQuery({ queryKey: ['holdings'], queryFn: async () => (await api.get('/holdings')).data.items });
  const metrics = useQuery({ queryKey: ['metrics'], queryFn: async () => (await api.get('/stocks/metrics')).data });
  const del = useMutation({
    mutationFn: (id) => api.delete(`/holdings/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['holdings'] }); qc.invalidateQueries({ queryKey: ['metrics'] }); },
    onError: (e) => alert(errMsg(e)),
  });

  const rows = useMemo(() => {
    const bySym = Object.fromEntries((metrics.data?.items ?? []).map((m) => [m.symbol, m]));
    const merged = (holdings.data ?? []).map((h) => ({ ...h, m: bySym[h.symbol] ?? {} }));
    const val = (r) => (sort.key === 'symbol' ? r.symbol : sort.key === 'value' ? r.quantity * (r.m.price ?? 0) : r.m[sort.key] ?? -Infinity);
    return merged.sort((a, b) => (val(a) > val(b) ? 1 : val(a) < val(b) ? -1 : 0) * sort.dir);
  }, [holdings.data, metrics.data, sort]);

  const th = (key, label) => (
    <th onClick={() => setSort((s) => ({ key, dir: s.key === key ? -s.dir : 1 }))} className="sortable" aria-sort={sort.key === key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}>
      {label}{sort.key === key ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}
    </th>
  );

  return (
    <>
      <SourceBanner source={metrics.data?.source} />
      <AddHolding />
      {holdings.isLoading && <p>Loading…</p>}
      {holdings.isError && <p className="error">{errMsg(holdings.error)}</p>}
      {holdings.data?.length === 0 && <p className="muted">No holdings yet. Add your first stock above.</p>}
      {rows.length > 0 && (
        <div className="scroll">
          <table>
            <thead><tr>
              {th('symbol', 'Stock')}<th>Qty</th><th>Avg ₹</th>{th('price', 'Price ₹')}{th('value', 'Value ₹')}
              {th('pe', 'PE')}{th('pb', 'P/B')}{th('roe', 'ROE')}{th('roce', 'ROCE')}{th('revGrowth', 'Rev growth')}{th('margin', 'Margin')}<th />
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r._id}>
                  <td><Link to={`/stock/${r.symbol}`}>{r.symbol}</Link> <span className="muted">{r.exchange}</span></td>
                  <td>{num(r.quantity, 4)}</td><td>{num(r.avgPrice)}</td><td>{num(r.m.price)}</td><td>{r.m.price == null ? '–' : num(r.quantity * r.m.price, 0)}</td>
                  <td>{num(r.m.pe)}</td><td>{num(r.m.pb)}</td><td>{pct(r.m.roe)}</td><td>{pct(r.m.roce)}</td><td>{pct(r.m.revGrowth)}</td><td>{pct(r.m.margin)}</td>
                  <td><button className="link danger" onClick={() => confirm(`Remove ${r.symbol}?`) && del.mutate(r._id)}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
