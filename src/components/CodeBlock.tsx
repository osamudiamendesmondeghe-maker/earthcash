import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CodeBlockProps {
  code: string;
  label?: string;
  maxHeightClass?: string;
  className?: string;
}

export function CodeBlock({ code, label, maxHeightClass = 'max-h-[420px]', className = '' }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored in restricted clipboard contexts
    }
  };

  return (
    <div
      className={`rounded-lg border border-slate-200 dark:border-slate-800 bg-[#0F1722] text-slate-100 overflow-hidden ${className}`}
    >
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800 bg-[#0B121B]">
        <span className="font-mono text-[11px] font-medium text-slate-400 tracking-wide truncate">
          {label ?? 'Example'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          aria-label="Copy code snippet"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-teal-400" />
              <span className="text-teal-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className={`docs-scroll overflow-auto p-4 text-[12.5px] leading-[1.6] font-mono ${maxHeightClass}`}>
        <code>{code}</code>
      </pre>
    </div>
  );
}
