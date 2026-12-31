import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Globe,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

interface CloudflareDomainSetupProps {
  defaultDomain?: string;
  activeAppBaseUrl?: string;
  onTestActiveUrl?: () => void;
}

interface DohAnswer {
  name: string;
  type: number;
  TTL: number;
  data: string;
}

interface DohResponse {
  Status: number;
  AD?: boolean;
  Answer?: DohAnswer[];
}

interface DomainDiagnostics {
  domain: string;
  checkedAt: string;
  nxdomain: boolean;
  nameservers: string[];
  isCloudflareNs: boolean;
  routingRecords: string[];
  dnssecSigned: boolean;
  dsRecords: string[];
  healthOk: boolean;
  healthStatus?: number;
  healthLatencyMs: number | null;
  error?: string;
}

function normalizeDomain(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
    .replace(/\.$/, '');
}

function isValidDomainName(domain: string): boolean {
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(
    domain
  );
}

async function queryCloudflareDoh(domain: string, type: 'NS' | 'A' | 'CNAME' | 'DS'): Promise<DohResponse> {
  const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=${type}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/dns-json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new Error(`DNS query failed with HTTP ${res.status}`);
  }
  return (await res.json()) as DohResponse;
}

export function CloudflareDomainSetup({
  defaultDomain = 'earthcash.io',
  activeAppBaseUrl,
  onTestActiveUrl,
}: CloudflareDomainSetupProps) {
  const [domainInput, setDomainInput] = useState<string>(defaultDomain);
  const [checking, setChecking] = useState<boolean>(false);
  const [diagnostics, setDiagnostics] = useState<DomainDiagnostics | null>(null);
  const [activeGuideTab, setActiveGuideTab] = useState<'register' | 'dns' | 'dnssec'>('register');

  const runDiagnostics = useCallback(async (rawDomain: string) => {
    const clean = normalizeDomain(rawDomain);
    if (!isValidDomainName(clean)) {
      setDiagnostics({
        domain: clean || rawDomain,
        checkedAt: new Date().toLocaleTimeString(),
        nxdomain: true,
        nameservers: [],
        isCloudflareNs: false,
        routingRecords: [],
        dnssecSigned: false,
        dsRecords: [],
        healthOk: false,
        healthLatencyMs: null,
        error: 'Enter a valid ASCII domain name (for example: earthcash.io). IDNs/Unicode are not supported by Cloudflare Registrar.',
      });
      return;
    }

    setChecking(true);
    try {
      const healthStart = performance.now();
      const [nsRes, aRes, cnameRes, dsRes, healthResult] = await Promise.all([
        queryCloudflareDoh(clean, 'NS'),
        queryCloudflareDoh(clean, 'A'),
        queryCloudflareDoh(clean, 'CNAME'),
        queryCloudflareDoh(clean, 'DS'),
        fetch(`https://${clean}/api/v1/health`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(4500),
        })
          .then((res) => ({
            ok: res.ok,
            status: res.status,
            latencyMs: Math.max(1, Math.round(performance.now() - healthStart)),
          }))
          .catch(() => ({ ok: false, status: undefined, latencyMs: null })),
      ]);

      const nameservers = (nsRes.Answer ?? [])
        .filter((a) => a.type === 2)
        .map((a) => a.data.replace(/\.$/, '').toLowerCase());

      const isCloudflareNs = nameservers.some((ns) => ns.endsWith('.ns.cloudflare.com'));

      const routingRecords = [
        ...(aRes.Answer ?? []).filter((a) => a.type === 1).map((a) => `A ${a.data}`),
        ...(cnameRes.Answer ?? [])
          .filter((a) => a.type === 5)
          .map((a) => `CNAME ${a.data.replace(/\.$/, '')}`),
      ];

      const dsRecords = (dsRes.Answer ?? [])
        .filter((a) => a.type === 43)
        .map((a) => a.data);

      const nxdomain = nsRes.Status === 3 && aRes.Status === 3 && nameservers.length === 0;
      const dnssecSigned = Boolean(dsRes.AD && dsRecords.length > 0);

      setDiagnostics({
        domain: clean,
        checkedAt: new Date().toLocaleTimeString(),
        nxdomain,
        nameservers,
        isCloudflareNs,
        routingRecords,
        dnssecSigned,
        dsRecords,
        healthOk: healthResult.ok,
        healthStatus: healthResult.status,
        healthLatencyMs: healthResult.latencyMs,
      });
    } catch {
      setDiagnostics({
        domain: clean,
        checkedAt: new Date().toLocaleTimeString(),
        nxdomain: false,
        nameservers: [],
        isCloudflareNs: false,
        routingRecords: [],
        dnssecSigned: false,
        dsRecords: [],
        healthOk: false,
        healthLatencyMs: null,
        error: 'Could not reach Cloudflare DNS-over-HTTPS (cloudflare-dns.com) from this browser.',
      });
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void runDiagnostics(defaultDomain);
  }, [defaultDomain, runDiagnostics]);

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 p-4 sm:p-5 space-y-4">
      {/* Header & Live Domain Input */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[14px] font-semibold text-slate-900 dark:text-white">
            <Lock className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <span>Cloudflare Custom Domain, DNS &amp; DNSSEC Setup</span>
          </div>
          <p className="text-[12.5px] text-slate-600 dark:text-slate-400">
            Live DNS-over-HTTPS inspection via <code className="font-mono text-[11.5px]">cloudflare-dns.com</code> to verify
            registration, nameservers, <code className="font-mono text-[11.5px]">signedDelegation</code> DNSSEC, and HTTPS health.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runDiagnostics(domainInput);
          }}
          className="flex items-center gap-2 w-full sm:w-auto"
        >
          <input
            type="text"
            value={domainInput}
            onChange={(e) => setDomainInput(e.target.value)}
            placeholder="earthcash.io"
            spellCheck={false}
            aria-label="Domain name to inspect"
            className="flex-1 sm:w-44 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[12px] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
          <button
            type="submit"
            disabled={checking}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-950 text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            {checking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>Check DNS &amp; DNSSEC</span>
          </button>
        </form>
      </div>

      {/* Live Diagnostics Grid */}
      {diagnostics && (
        <div className="space-y-2.5">
          {diagnostics.error && (
            <div className="p-2.5 rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-[12px] text-amber-800 dark:text-amber-300">
              {diagnostics.error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12px]">
            {/* 1. Registration & Nameservers */}
            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B121B] p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-500 dark:text-slate-400">
                  1. Registration &amp; NS
                </span>
                {diagnostics.nxdomain ? (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    <ShieldAlert className="w-3.5 h-3.5" /> NXDOMAIN
                  </span>
                ) : diagnostics.isCloudflareNs ? (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Cloudflare NS
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    <Globe className="w-3.5 h-3.5" /> Registered
                  </span>
                )}
              </div>
              <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 break-all">
                {diagnostics.nxdomain
                  ? `${diagnostics.domain} is not yet delegated in DNS (ready to register).`
                  : diagnostics.nameservers.length > 0
                    ? diagnostics.nameservers.join(', ')
                    : 'No NS records returned.'}
              </div>
            </div>

            {/* 2. DNS Routing */}
            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B121B] p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-500 dark:text-slate-400">
                  2. DNS Routing (A / CNAME)
                </span>
                {diagnostics.routingRecords.length > 0 ? (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Resolving
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    <ShieldAlert className="w-3.5 h-3.5" /> Not pointed
                  </span>
                )}
              </div>
              <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 break-all">
                {diagnostics.routingRecords.length > 0
                  ? diagnostics.routingRecords.slice(0, 2).join(' · ')
                  : 'Add an A or proxied CNAME record pointing to your published server.'}
              </div>
            </div>

            {/* 3. DNSSEC */}
            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B121B] p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-500 dark:text-slate-400">
                  3. DNSSEC (DS Record)
                </span>
                {diagnostics.dnssecSigned ? (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="w-3.5 h-3.5" /> signedDelegation
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    <ShieldAlert className="w-3.5 h-3.5" /> Unsigned
                  </span>
                )}
              </div>
              <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate">
                {diagnostics.dnssecSigned
                  ? `${diagnostics.dsRecords.length} DS record(s) validated (AD=true)`
                  : 'Enable one-click DNSSEC in Cloudflare (1–2 days registry propagation).'}
              </div>
            </div>

            {/* 4. HTTPS Health */}
            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B121B] p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-500 dark:text-slate-400">
                  4. API HTTPS Health
                </span>
                {diagnostics.healthOk ? (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                    <CheckCircle2 className="w-3.5 h-3.5" /> HTTP {diagnostics.healthStatus} · {diagnostics.healthLatencyMs} ms
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    {diagnostics.healthStatus ? `HTTP ${diagnostics.healthStatus}` : 'Unreachable'}
                  </span>
                )}
              </div>
              <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate">
                https://{diagnostics.domain}/api/v1/health
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cloudflare Registrar & DNSSEC Runbook Tabs */}
      <div className="border-t border-slate-200 dark:border-slate-800 pt-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center p-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            {(
              [
                { id: 'register', label: '1. Cloudflare Registrar' },
                { id: 'dns', label: '2. DNS & TLS Routing' },
                { id: 'dnssec', label: '3. Enable DNSSEC' },
              ] as const
            ).map((step) => (
              <button
                key={step.id}
                type="button"
                onClick={() => setActiveGuideTab(step.id)}
                className={`px-2.5 py-1 text-[11.5px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  activeGuideTab === step.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {step.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11.5px]">
            <a
              href="https://dash.cloudflare.com/?to=/:account/registrar/register"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-teal-700 dark:text-teal-400 hover:underline"
            >
              <span>Cloudflare Registrar</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="https://dash.cloudflare.com/?to=/:account/registrar/domains"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-teal-700 dark:text-teal-400 hover:underline"
            >
              <span>Manage Domains</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="https://lookup.icann.org/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-400 hover:underline"
            >
              <span>ICANN WHOIS</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {activeGuideTab === 'register' && (
          <div className="text-[12.5px] text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed">
            <ol className="list-decimal list-inside space-y-1">
              <li>
                Open <strong>Cloudflare Dashboard → Register domains</strong>, search for{' '}
                <code className="font-mono text-[11.5px]">earthcash.io</code> (ASCII characters only — no IDN/Unicode), and click <strong>Purchase</strong>.
              </li>
              <li>
                Select your term (up to 10 years; Auto-renew is enabled by default) and enter{' '}
                <strong>ASCII-only</strong> contact details (First/Last Name min 2 letters, non-numeric Address 1, valid phone &amp; postal code). WHOIS personal data is redacted automatically.
              </li>
              <li>
                Complete payment and immediately verify your <strong>ICANN registrant email</strong> — unverified domains are placed on hold with parking nameservers until confirmed.
              </li>
            </ol>
            <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
              Note: Domains registered on Cloudflare Registrar automatically use Cloudflare nameservers and cannot switch to external NS while hosted there.
            </p>
          </div>
        )}

        {activeGuideTab === 'dns' && (
          <div className="text-[12.5px] text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed">
            <ol className="list-decimal list-inside space-y-1">
              <li>
                Publish this app (or deploy the Docker Compose stack) so the Express API has a live HTTPS origin.
              </li>
              <li>
                In Cloudflare <strong>DNS → Records</strong>, add a proxied <code className="font-mono text-[11.5px]">CNAME</code> (or{' '}
                <code className="font-mono text-[11.5px]">A</code>) record for <code className="font-mono text-[11.5px]">@</code>{' '}
                (<code className="font-mono text-[11.5px]">earthcash.io</code>) pointing to your published origin.
              </li>
              <li>
                Under <strong>SSL/TLS → Overview</strong>, select <strong>Full (strict)</strong> so traffic to{' '}
                <code className="font-mono text-[11.5px]">/api/v1/*</code> is end-to-end encrypted, then click <strong>Check DNS &amp; DNSSEC</strong> above.
              </li>
            </ol>
          </div>
        )}

        {activeGuideTab === 'dnssec' && (
          <div className="text-[12.5px] text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed">
            <ol className="list-decimal list-inside space-y-1">
              <li>
                In Cloudflare Dashboard, go to <strong>Manage Domains</strong>, find{' '}
                <code className="font-mono text-[11.5px]">earthcash.io</code>, and select <strong>Manage</strong>.
              </li>
              <li>
                Open <strong>Configuration → Enable DNSSEC</strong>. Cloudflare automatically publishes{' '}
                <code className="font-mono text-[11.5px]">CDS</code>/<code className="font-mono text-[11.5px]">CDNSKEY</code> records and sends the{' '}
                <code className="font-mono text-[11.5px]">DS</code> record to the registry.
              </li>
              <li>
                Allow <strong>1–2 days</strong> for registry propagation, then confirm under{' '}
                <strong>DNS → Settings → DNSSEC</strong> or click <strong>Check DNS &amp; DNSSEC</strong> above until status reads{' '}
                <code className="font-mono text-[11.5px]">signedDelegation</code>.
              </li>
            </ol>
          </div>
        )}
      </div>

      {/* Active App URL Quick Action */}
      {activeAppBaseUrl && (
        <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11.5px] text-slate-600 dark:text-slate-400 truncate">
            Active app URL right now: {activeAppBaseUrl}
          </span>
          {onTestActiveUrl && (
            <button
              type="button"
              onClick={onTestActiveUrl}
              className="text-[11.5px] font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              Test Active URL
            </button>
          )}
        </div>
      )}
    </div>
  );
}
