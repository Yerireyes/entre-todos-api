import { useQuery } from '@tanstack/react-query';
import { getHealth } from '../lib/api';

/** Indicador de conexión con la API (útil en desarrollo y como ejemplo de TanStack Query). */
export function ApiStatus() {
  const health = useQuery({ queryKey: ['health'], queryFn: getHealth, refetchInterval: 30_000 });

  const { label, dot } = health.isPending
    ? { label: 'Conectando con la API…', dot: 'bg-white/60 animate-pulse' }
    : health.isError
      ? { label: 'API sin conexión', dot: 'bg-coral' }
      : health.data.status === 'ok'
        ? { label: 'API conectada', dot: 'bg-emerald-300' }
        : {
            label: `API con problemas (BD: ${health.data.checks.database}, Redis: ${health.data.checks.redis})`,
            dot: 'bg-sun',
          };

  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold">
      <span className={`size-2.5 rounded-full ${dot}`} aria-hidden />
      {label}
    </span>
  );
}
