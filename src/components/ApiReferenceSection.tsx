import { useEffect, useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import { API_ENDPOINTS, type EndpointDoc } from '../data/apiSpec';
import {
  buildRequestSnippet,
  type CodeLang,
  type EndpointAuthMode,
} from '../utils/codeSnippets';
import { CodeBlock } from './CodeBlock';
import { DocsDownloadPanel } from './DocsDownloadPanel';
import { BroadcastTokenGenerator } from './BroadcastTokenGenerator';
import { apiUrl } from '../lib/apiBase';

interface ApiReferenceSectionProps {
  selectedEndpointId: string;
  onSelectEndpoint: (id: string) => void;
}

const LANGS: { id: CodeLang; label: string }[] = [
  { id: 'nodejs', label: 'Node.js' },
  { id: 'python', label: 'Python' },
  { id: 'curl', label: 'cURL' },
  { id: 'go', label: 'Go' },
];

export function ApiReferenceSection({
  selectedEndpointId,
  onSelectEndpoint,
}: ApiReferenceSectionProps) {
  const endpoint: EndpointDoc =
    API_ENDPOINTS.find((e) => e.id === selectedEndpointId) ?? API_ENDPOINTS[0];

  const [currencyPreset, setCurrencyPreset] = useState<'NGN' | 'USD'>('NGN');
  const [lang, setLang] = useState<CodeLang>('nodejs');
  const [snippetTarget, setSnippetTarget] = useState<'live' | 'active' | 'local'>('live');
  const [bodyText, setBodyText] = useState<string>(
    JSON.stringify(endpoint.defaultBodies.NGN, null, 2)
  );
  const [idempotencyKey, setIdempotencyKey] = useState<string>(
    `idem_${Math.random().toString(16).slice(2, 10)}`
  );
  const [sandboxPathOverride, setSandboxPathOverride] = useState<string>(endpoint.sandboxPath);

  const [running, setRunning] = useState(false);
  const [liveStatus, setLiveStatus] = useState<number | null>(null);
  const [liveLatencyMs, setLiveLatencyMs] = useState<number | null>(null);
  const [liveResponse, setLiveResponse] = useState<string | null>(null);

  useEffect(() => {
    setBodyText(JSON.stringify(endpoint.defaultBodies[currencyPreset], null, 2));
    setSandboxPathOverride(endpoint.sandboxPath);
    setLiveStatus(null);
    setLiveLatencyMs(null);
    setLiveResponse(null);
  }, [endpoint, currencyPreset]);

  let parsedBody: Record<string, unknown> = {};
  try {
    parsedBody = bodyText.trim() ? JSON.parse(bodyText) : {};
  } catch {
    parsedBody = endpoint.defaultBodies[currencyPreset];
  }

  const authMode: EndpointAuthMode =
    endpoint.id === 'onchain-broadcast'
      ? 'broadcast'
      : endpoint.id === 'onchain-verify-tx'
        ? 'none'
        : 'api_key';

  const activeOriginBaseUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/v1`
      : 'https://earth-ramp-hub.ai.studio/api/v1';

  const snippetBaseUrl =
    snippetTarget === 'local'
      ? 'http://localhost:3000/api/v1'
      : snippetTarget === 'active'
        ? activeOriginBaseUrl
        : 'https://earth-ramp-hub.ai.studio/api/v1';

  const snippetPath = sandboxPathOverride.trim() || endpoint.path;

  const snippet = buildRequestSnippet(lang, endpoint.method, snippetPath, parsedBody, {
    idempotent: endpoint.idempotent,
    baseUrl: snippetBaseUrl,
    authMode,
    idempotencyKey,
  });

  const handleRun = async () => {
    setRunning(true);
    setLiveResponse(null);
    const start = performance.now();
    try {
      const headers: Record<string, string> = {
        Authorization: 'Bearer sk_test_earthcash_sandbox_key',
      };
      if (endpoint.idempotent && idempotencyKey.trim()) {
        headers['Idempotency-Key'] = idempotencyKey.trim();
      }
      if (endpoint.method === 'POST') {
        headers['Content-Type'] = 'application/json';
      }

      const res = await fetch(apiUrl(sandboxPathOverride), {
        method: endpoint.method,
        headers,
        ...(endpoint.method === 'POST' ? { body: bodyText } : {}),
      });
      const elapsed = Math.round(performance.now() - start);
      const data = await res.json().catch(() => ({}));
      setLiveStatus(res.status);
      setLiveLatencyMs(elapsed);
      setLiveResponse(JSON.stringify(data, null, 2));
    } catch (err) {
      setLiveStatus(0);
      setLiveLatencyMs(Math.round(performance.now() - start));
      setLiveResponse(JSON.stringify({ error: { message: String(err) } }, null, 2));
    } finally {
      setRunning(false);
    }
  };

  const groups = ['Quotes & Orders', 'Liquidity', 'On-Chain Settlement', 'Wallets & Identity', 'Webhooks & Sandbox'] as const;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-2">
          <h1 className="text-[30px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
            Developer API Reference
          </h1>
          <p className="text-[15px] text-slate-600 dark:text-slate-300 max-w-2xl">
            Complete schema specifications for Earth Cash POST and GET endpoints. Execute live
            requests directly against the built-in sandbox server below.
          </p>
        </div>

        <DocsDownloadPanel compact />
      </div>

      {/* Endpoint Picker Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pb-6 border-b border-slate-200 dark:border-slate-800">
        {groups.map((grp) => (
          <div key={grp} className="space-y-2">
            <div className="text-[12px] font-semibold text-slate-500 dark:text-slate-400">
              {grp}
            </div>
            <div className="space-y-1">
              {API_ENDPOINTS.filter((ep) => ep.group === grp).map((ep) => {
                const active = ep.id === endpoint.id;
                return (
                  <button
                    key={ep.id}
                    type="button"
                    onClick={() => onSelectEndpoint(ep.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-left text-[13px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200 font-semibold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span
                      className={`font-mono text-[10.5px] font-semibold w-10 shrink-0 ${
                        ep.method === 'POST'
                          ? 'text-teal-700 dark:text-teal-400'
                          : 'text-blue-700 dark:text-blue-400'
                      }`}
                    >
                      {ep.method}
                    </span>
                    <span className="truncate">{ep.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Selected Endpoint Detail */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        {/* Left: Specification */}
        <div className="xl:col-span-7 space-y-8">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`font-mono text-[11.5px] font-semibold px-2 py-0.5 rounded ${
                  endpoint.method === 'POST'
                    ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800'
                    : 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                }`}
              >
                {endpoint.method}
              </span>
              <code className="font-mono text-[14px] font-medium text-slate-900 dark:text-white break-all">
                {endpoint.path}
              </code>
              {endpoint.idempotent && (
                <span className="text-[12px] text-slate-500 dark:text-slate-400">
                  · Idempotency-Key required
                </span>
              )}
            </div>
            <h2 className="text-[24px] font-semibold tracking-[-0.015em] text-slate-900 dark:text-white">
              {endpoint.title}
            </h2>
            <p className="text-[14.5px] leading-[1.65] text-slate-600 dark:text-slate-300">
              {endpoint.description}
            </p>
          </div>

          {/* Headers Table */}
          <div className="space-y-3">
            <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">Headers</h3>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800 text-[13px]">
              {endpoint.headers.map((h) => (
                <div key={h.name} className="py-3 grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="sm:col-span-4 font-mono text-[12.5px] font-medium text-slate-900 dark:text-slate-100">
                    {h.name}
                    {h.required && (
                      <span className="ml-2 font-sans text-[11px] font-medium text-teal-700 dark:text-teal-400">
                        required
                      </span>
                    )}
                  </div>
                  <div className="sm:col-span-8 text-slate-600 dark:text-slate-300">{h.description}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Request Parameters Table */}
          <div className="space-y-3">
            <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">
              {endpoint.method === 'POST' ? 'Request Body Parameters' : 'Path & Query Parameters'}
            </h3>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800 text-[13px]">
              {endpoint.requestParams.map((p) => (
                <div key={p.name} className="py-3 space-y-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <code className="font-mono text-[12.5px] font-semibold text-slate-900 dark:text-white">
                      {p.name}
                    </code>
                    <span className="font-mono text-[11.5px] text-slate-500 dark:text-slate-400">
                      {p.type}
                    </span>
                    <span
                      className={`text-[11px] font-medium ${
                        p.required
                          ? 'text-teal-700 dark:text-teal-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {p.required ? 'required' : 'optional'}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-[1.55]">{p.description}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Response Fields */}
          <div className="space-y-3">
            <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">Response Fields</h3>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800 text-[13px]">
              {endpoint.responseParams.map((p) => (
                <div key={p.name} className="py-2.5 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3">
                  <div className="sm:w-52 shrink-0 flex items-baseline gap-2">
                    <code className="font-mono text-[12.5px] font-medium text-slate-900 dark:text-slate-100">
                      {p.name}
                    </code>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{p.type}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{p.description}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Possible Errors */}
          <div className="space-y-3">
            <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">Possible Errors</h3>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800 text-[13px]">
              {endpoint.possibleErrors.map((e) => (
                <div key={e.code} className="py-2.5 flex flex-wrap items-baseline gap-3">
                  <span className="font-mono text-[12px] font-semibold text-red-700 dark:text-red-400 tabular-nums w-10">
                    {e.status}
                  </span>
                  <code className="font-mono text-[12.5px] text-slate-900 dark:text-slate-100">{e.code}</code>
                  <span className="text-slate-600 dark:text-slate-300">{e.summary}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Interactive Sandbox Console + Multi-Lang Snippet */}
        <div className="xl:col-span-5 space-y-6 xl:sticky xl:top-20">
          {/* Interactive Sandbox Runner */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F1722] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[13.5px] font-semibold text-slate-900 dark:text-white">
                Interactive Sandbox
              </div>
              {endpoint.method === 'POST' && (
                <div className="inline-flex items-center p-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800">
                  {(['NGN', 'USD'] as const).map((cur) => (
                    <button
                      key={cur}
                      type="button"
                      onClick={() => setCurrencyPreset(cur)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                        currencyPreset === cur
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {cur}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11.5px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Sandbox Target Path
              </label>
              <input
                type="text"
                value={sandboxPathOverride}
                onChange={(e) => setSandboxPathOverride(e.target.value)}
                className="w-full px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[12px] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            {endpoint.idempotent && (
              <div>
                <label className="block text-[11.5px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Idempotency-Key Header
                </label>
                <input
                  type="text"
                  value={idempotencyKey}
                  onChange={(e) => setIdempotencyKey(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[12px] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            )}

            {endpoint.method === 'POST' && (
              <div>
                <label className="block text-[11.5px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Request JSON Body
                </label>
                <textarea
                  value={bodyText}
                  onChange={(e) => setBodyText(e.target.value)}
                  rows={10}
                  spellCheck={false}
                  className="docs-scroll w-full p-3 rounded-md border border-slate-300 dark:border-slate-700 bg-[#0B121B] text-slate-100 font-mono text-[12px] leading-[1.55] focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
            )}

            <button
              type="button"
              onClick={handleRun}
              disabled={running}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950 text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
            >
              {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              <span>Send Sandbox {endpoint.method} Request</span>
            </button>

            {liveResponse !== null && (
              <CodeBlock
                code={liveResponse}
                label={`Response · HTTP ${liveStatus} · ${liveLatencyMs} ms`}
                maxHeightClass="max-h-[280px]"
              />
            )}
          </div>

          {/* Code Snippet Generator */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-300">
                  Code Generator
                </span>
                <div className="inline-flex items-center p-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  {(
                    [
                      { id: 'live', label: 'Live URL' },
                      { id: 'local', label: 'Docker :3000' },
                      { id: 'active', label: 'Active Host' },
                    ] as const
                  ).map((target) => (
                    <button
                      key={target.id}
                      type="button"
                      onClick={() => setSnippetTarget(target.id)}
                      className={`px-2 py-0.5 text-[10.5px] font-mono rounded transition-colors cursor-pointer whitespace-nowrap ${
                        snippetTarget === target.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm font-medium'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {target.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="inline-flex items-center p-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                {LANGS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setLang(l.id)}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      lang === l.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
            <CodeBlock
              code={snippet}
              label={`${endpoint.method} ${endpoint.path} · ${LANGS.find((l) => l.id === lang)?.label ?? lang}`}
              maxHeightClass="max-h-[320px]"
            />
          </div>

          <BroadcastTokenGenerator compact />
        </div>
      </div>
    </div>
  );
}
