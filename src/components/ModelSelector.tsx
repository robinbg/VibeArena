import { useMemo, useState, useEffect, useRef } from 'react';
import { Sparkles, Brain, Zap, ChevronDown, Check } from 'lucide-react';
import { useModels, type ModelInfo } from '../hooks/useModels';

/**
 * Compact dropdown that surfaces the curated AI model catalog (from
 * /api/v1/ai/models) split into "Fast" and "Thinking" groups. Selection is
 * persisted via the hook's localStorage helper.
 */
interface Props {
  /** Optional callback fired when the user picks a different model id. */
  onChange?: (id: string) => void;
  /** Render the trigger button with this Tailwind size. Defaults to "sm". */
  size?: 'sm' | 'md';
  /** Additional Tailwind classes appended to the trigger. */
  className?: string;
  /** When true, hides reasoning models (used in token-tight contests). */
  fastOnly?: boolean;
}

export default function ModelSelector({ onChange, size = 'sm', className = '', fastOnly = false }: Props) {
  const { catalog, loading, selected, setSelected } = useModels();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  const groups = useMemo(() => {
    if (!catalog) return { fast: [] as ModelInfo[], thinking: [] as ModelInfo[] };
    const fast = catalog.models.filter((m) => !m.reasoning);
    const thinking = catalog.models.filter((m) => m.reasoning);
    return { fast, thinking: fastOnly ? [] : thinking };
  }, [catalog, fastOnly]);

  const current = useMemo(() => {
    if (!catalog) return null;
    return catalog.models.find((m) => m.id === selected) ?? null;
  }, [catalog, selected]);

  const padY = size === 'md' ? 'py-2' : 'py-1';
  const fontSize = size === 'md' ? 'text-sm' : 'text-xs';

  if (loading || !catalog) {
    return (
      <div className={`inline-flex items-center gap-2 px-3 ${padY} ${fontSize} rounded-md bg-gray-800 text-gray-500 ${className}`.trim()}>
        <Sparkles className="w-3.5 h-3.5" />
        Loading models…
      </div>
    );
  }

  const pick = (id: string) => {
    setSelected(id);
    onChange?.(id);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`.trim()}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 px-2.5 ${padY} ${fontSize} rounded-md bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-200 transition-colors`}
        title={current?.description ?? ''}
      >
        {current?.reasoning ? (
          <Brain className="w-3.5 h-3.5 text-purple-400" />
        ) : (
          <Zap className="w-3.5 h-3.5 text-emerald-400" />
        )}
        <span className="font-medium">{current?.label ?? catalog.default}</span>
        <ChevronDown className="w-3 h-3 text-gray-500" />
      </button>
      {open && (
        <div className="absolute right-0 mt-1.5 w-72 bg-gray-900 border border-gray-700 rounded-lg shadow-xl z-50 overflow-hidden">
          {groups.fast.length > 0 && (
            <Section
              icon={<Zap className="w-3.5 h-3.5 text-emerald-400" />}
              label="Fast — no chain-of-thought"
              items={groups.fast}
              selected={selected}
              onPick={pick}
            />
          )}
          {groups.thinking.length > 0 && (
            <Section
              icon={<Brain className="w-3.5 h-3.5 text-purple-400" />}
              label="Thinking — reasoning models, ~10× completion tokens"
              items={groups.thinking}
              selected={selected}
              onPick={pick}
            />
          )}
        </div>
      )}
    </div>
  );
}

interface SectionProps {
  icon: React.ReactNode;
  label: string;
  items: ModelInfo[];
  selected: string | null;
  onPick: (id: string) => void;
}

function Section({ icon, label, items, selected, onPick }: SectionProps) {
  return (
    <div className="py-1">
      <div className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] uppercase tracking-wide text-gray-500 bg-gray-900/80 border-b border-gray-800">
        {icon}
        <span>{label}</span>
      </div>
      {items.map((m) => {
        const isSel = m.id === selected;
        return (
          <button
            key={m.id}
            onClick={() => onPick(m.id)}
            className={`w-full text-left px-3 py-2 hover:bg-gray-800/80 transition-colors ${
              isSel ? 'bg-gray-800/60' : ''
            }`}
          >
            <div className="flex items-start gap-2">
              <Check
                className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 ${
                  isSel ? 'text-purple-400' : 'opacity-0'
                }`}
              />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-gray-100 truncate">{m.label}</div>
                <div className="text-[11px] text-gray-500 truncate">{m.description}</div>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
