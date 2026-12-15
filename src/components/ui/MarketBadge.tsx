import { Store } from 'lucide-react';

interface MarketBadgeProps {
  name?: string | null;
  className?: string;
}

// Selo pequeno com o nome do mercado (usado nas listas quando há mais de um mercado)
export function MarketBadge({ name, className = '' }: MarketBadgeProps) {
  if (!name) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100 px-1.5 py-0.5 rounded-full whitespace-nowrap ${className}`}
    >
      <Store size={10} /> {name}
    </span>
  );
}
