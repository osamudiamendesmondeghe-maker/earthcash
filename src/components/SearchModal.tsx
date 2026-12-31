import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { API_ENDPOINTS } from '../data/apiSpec';
import { ERROR_CODES, WEBHOOK_EVENTS } from '../data/guidesData';

interface SearchResult {
  id: string;
  label: string;
  sub: string;
  group: string;
  targetSection: 'overview' | 'flow' | 'api' | 'webhooks' | 'errors' | 'identity';
  endpointId?: string;
}

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (section: 'overview' | 'flow' | 'api' | 'webhooks' | 'errors' | 'identity', endpointId?: string) => void;
}

const ALL_ITEMS: SearchResult[] = [
  ...API_ENDPOINTS.map((ep) => ({
    id: `ep-${ep.id}`,
    label: `${ep.method} ${ep.path}`,
    sub: `${ep.title} — ${ep.summary}`,
    group: 'API Endpoints',
    targetSection: 'api' as const,
    endpointId: ep.id,
  })),
  ...WEBHOOK_EVENTS.map((ev) => ({
    id: `wh-${ev.type}`,
    label: ev.type,
    sub: ev.trigger,
    group: 'Webhooks',
    targetSection: 'webhooks' as const,
  })),
  ...ERROR_CODES.map((er) => ({
    id: `err-${er.code}`,
    label: `${er.code} (${er.http})`,
    sub: er.message,
    group: 'Errors',
    targetSection: 'errors' as const,
  })),
  {
    id: 'guide-pop',
    label: 'World ID Proof of Personhood & WLD Contracts',
    sub: 'Semaphore Groth16 zero-knowledge proofs and Optimism / Ethereum contract addresses.',
    group: 'Guides',
    targetSection: 'identity',
  },
  {
    id: 'guide-flow',
    label: 'Step-by-Step USD & NGN Checkout Simulator',
    sub: 'Interactive 7-stage transaction flow with live sandbox execution.',
    group: 'Guides',
    targetSection: 'flow',
  },
];

export function SearchModal({ open, onClose, onNavigate }: SearchModalProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const results = q
    ? ALL_ITEMS.filter(
        (it) =>
          it.label.toLowerCase().includes(q) ||
          it.sub.toLowerCase().includes(q) ||
          it.group.toLowerCase().includes(q)
      ).slice(0, 12)
    : ALL_ITEMS.slice(0, 8);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-start justify-center pt-[12vh] px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1722] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search endpoints, NGN/USD rails, webhooks, or error codes..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            aria-label="Close search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="docs-scroll max-h-[380px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
          {results.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No results matching &ldquo;{query}&rdquo;.
            </div>
          ) : (
            results.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.targetSection, item.endpointId);
                  onClose();
                }}
                className="w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-[12.5px] font-semibold text-slate-900 dark:text-white truncate">
                    {item.label}
                  </span>
                  <span className="text-[11px] text-slate-400 shrink-0">{item.group}</span>
                </div>
                <div className="text-[12.5px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {item.sub}
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
