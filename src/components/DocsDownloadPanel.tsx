import { useState } from 'react';
import { Check, Copy, Download, FileCode2, FileJson, FileText } from 'lucide-react';
import { API_ENDPOINTS } from '../data/apiSpec';
import {
  buildFullMarkdownDocs,
  buildOpenApiJson,
  buildPostmanJson,
  triggerFileDownload,
} from '../utils/docsExport';
import { getApiOrigin, LIVE_API_ORIGIN } from '../lib/apiBase';

interface DocsDownloadPanelProps {
  compact?: boolean;
}

export function DocsDownloadPanel({ compact = false }: DocsDownloadPanelProps) {
  const [downloadedId, setDownloadedId] = useState<string | null>(null);
  const [copiedCurl, setCopiedCurl] = useState(false);

  const origin =
    getApiOrigin() ||
    (typeof window !== 'undefined' ? window.location.origin : LIVE_API_ORIGIN);
  const curlCommand = `curl -fsSL ${origin}/api/v1/docs/markdown -o earthcash-onramp-api-docs.md && curl -fsSL ${origin}/api/v1/docs/openapi.json -o earthcash-onramp-openapi-3.1.json`;

  const flashDownload = (id: string) => {
    setDownloadedId(id);
    window.setTimeout(() => setDownloadedId((prev) => (prev === id ? null : prev)), 2200);
  };

  const handleDownloadMarkdown = () => {
    triggerFileDownload(
      'earthcash-onramp-api-docs.md',
      buildFullMarkdownDocs(),
      'text/markdown;charset=utf-8'
    );
    flashDownload('markdown');
  };

  const handleDownloadOpenApi = () => {
    triggerFileDownload(
      'earthcash-onramp-openapi-3.1.json',
      buildOpenApiJson(),
      'application/json;charset=utf-8'
    );
    flashDownload('openapi');
  };

  const handleDownloadPostman = () => {
    triggerFileDownload(
      'earthcash-onramp-postman-collection.json',
      buildPostmanJson(),
      'application/json;charset=utf-8'
    );
    flashDownload('postman');
  };

  const handleCopyCurl = async () => {
    try {
      await navigator.clipboard.writeText(curlCommand);
      setCopiedCurl(true);
      window.setTimeout(() => setCopiedCurl(false), 2000);
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  };

  const items = [
    {
      id: 'markdown',
      title: 'Full Ramp API Handbook',
      filename: 'earthcash-onramp-api-docs.md',
      format: 'Markdown (.md)',
      description: `All ${API_ENDPOINTS.length} endpoints, USD & NGN payment rails, HMAC webhook code, World ID verification, live EVM broadcast setup, error matrix, and Docker/PostgreSQL guide.`,
      icon: FileText,
      action: handleDownloadMarkdown,
      cta: 'Download .md',
    },
    {
      id: 'openapi',
      title: 'OpenAPI 3.1 Specification',
      filename: 'earthcash-onramp-openapi-3.1.json',
      format: 'JSON (.json)',
      description:
        'Machine-readable schema for Swagger UI, Stoplight, Fern, and automated TypeScript, Python, or Go SDK generators.',
      icon: FileJson,
      action: handleDownloadOpenApi,
      cta: 'Download OpenAPI',
    },
    {
      id: 'postman',
      title: 'Postman Collection v2.1',
      filename: 'earthcash-onramp-postman-collection.json',
      format: 'JSON (.json)',
      description:
        'Ready-to-import request folders with pre-configured base_url, Bearer API key variables, Idempotency-Key headers, and NGN sample payloads.',
      icon: FileCode2,
      action: handleDownloadPostman,
      cta: 'Download Postman',
    },
  ];

  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleDownloadMarkdown}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {downloadedId === 'markdown' ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
          <span>Full Docs (.md)</span>
        </button>
        <button
          type="button"
          onClick={handleDownloadOpenApi}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {downloadedId === 'openapi' ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
          <span>OpenAPI 3.1</span>
        </button>
        <button
          type="button"
          onClick={handleDownloadPostman}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {downloadedId === 'postman' ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
          <span>Postman v2.1</span>
        </button>
      </div>
    );
  }

  return (
    <section
      id="download-docs"
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F1722] p-6 space-y-5"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-[20px] font-semibold tracking-[-0.015em] text-slate-900 dark:text-white">
            Download Full Ramp API Documentation
          </h2>
          <p className="text-[14px] text-slate-600 dark:text-slate-300 max-w-2xl">
            Grab the complete builder package offline to drop into your repository, import into
            Postman or Swagger, or feed into your coding tools.
          </p>
        </div>
        <span className="font-mono text-[12px] text-slate-500 dark:text-slate-400">
          {API_ENDPOINTS.length} endpoints · v2026-10-01
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {items.map((item) => {
          const Icon = item.icon;
          const isDone = downloadedId === item.id;
          return (
            <div
              key={item.id}
              className="flex flex-col justify-between gap-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C28] p-4"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-slate-900 dark:text-white">
                  <Icon className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                  <span className="text-[14px] font-semibold">{item.title}</span>
                </div>
                <div className="font-mono text-[11.5px] text-slate-500 dark:text-slate-400">
                  {item.format}
                </div>
                <p className="text-[13px] leading-[1.55] text-slate-600 dark:text-slate-300">
                  {item.description}
                </p>
              </div>
              <button
                type="button"
                onClick={item.action}
                className={`w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  item.id === 'markdown'
                    ? 'bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950'
                    : 'border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {isDone ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
                <span>{isDone ? `Saved ${item.filename}` : item.cta}</span>
              </button>
            </div>
          );
        })}
      </div>

      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Or fetch directly from your terminal
          </div>
          <code className="block font-mono text-[12px] text-slate-800 dark:text-slate-200 truncate">
            {curlCommand}
          </code>
        </div>
        <button
          type="button"
          onClick={handleCopyCurl}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copiedCurl ? <Check className="w-3.5 h-3.5 text-teal-600" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedCurl ? 'Copied' : 'Copy cURL'}</span>
        </button>
      </div>
    </section>
  );
}
