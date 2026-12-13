import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errMsg } from '../api.js';

export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: async () => (await api.get('/settings')).data });

export default function DataSourceToggle() {
  const qc = useQueryClient();
  const { data } = useSettings();
  const mut = useMutation({
    mutationFn: (dataSource) => api.patch('/settings', { dataSource }),
    // metrics and news depend on the source, so drop everything cached
    onSuccess: () => qc.invalidateQueries(),
    onError: (e) => alert(errMsg(e)),
  });
  if (!data) return null;
  const opt = (value, label, disabled, title) => (
    <button type="button" className={data.dataSource === value ? 'seg active' : 'seg'} disabled={disabled || mut.isPending}
      title={title} onClick={() => data.dataSource !== value && mut.mutate(value)}>{label}</button>
  );
  return (
    <div className="toggle" role="group" aria-label="Data source">
      <span className="muted">Data:</span>
      {opt('sample', 'Sample')}
      {opt('live', 'Live (NSE/BSE)', !data.liveAvailable, data.liveAvailable ? '' : 'Live providers are not configured yet')}
    </div>
  );
}
