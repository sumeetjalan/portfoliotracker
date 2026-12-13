import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errMsg } from '../api.js';

export default function AddHolding() {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(null);
  const [quantity, setQuantity] = useState('');
  const [avgPrice, setAvgPrice] = useState('');
  const [error, setError] = useState('');

  const { data } = useQuery({
    queryKey: ['search', q],
    queryFn: async () => (await api.get('/companies/search', { params: { q } })).data.items,
    enabled: q.length > 0 && !picked,
  });
  const add = useMutation({
    mutationFn: (body) => api.post('/holdings', body),
    onSuccess: () => {
      setQ(''); setPicked(null); setQuantity(''); setAvgPrice(''); setError('');
      qc.invalidateQueries({ queryKey: ['holdings'] });
      qc.invalidateQueries({ queryKey: ['metrics'] });
    },
    onError: (e) => setError(errMsg(e)),
  });

  const submit = (e) => {
    e.preventDefault();
    if (!picked) return setError('Pick a company from the suggestions');
    add.mutate({ symbol: picked.symbol, exchange: picked.exchange, quantity: Number(quantity), avgPrice: Number(avgPrice) });
  };
  return (
    <form className="card row" onSubmit={submit}>
      <div className="grow suggest">
        <label>Company or symbol
          <input value={picked ? `${picked.symbol} – ${picked.name}` : q} onChange={(e) => { setPicked(null); setQ(e.target.value); }} placeholder="e.g. TCS" />
        </label>
        {!picked && data?.length > 0 && (
          <ul>{data.map((c) => <li key={c._id}><button type="button" onClick={() => setPicked(c)}>{c.symbol} <span className="muted">{c.name} · {c.exchange}</span></button></li>)}</ul>
        )}
      </div>
      <label>Quantity<input type="number" min="0" step="any" required value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label>
      <label>Avg buy price (₹)<input type="number" min="0" step="any" required value={avgPrice} onChange={(e) => setAvgPrice(e.target.value)} /></label>
      <button disabled={add.isPending}>Add holding</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
