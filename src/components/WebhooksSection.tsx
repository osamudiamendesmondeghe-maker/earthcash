import { useState } from 'react';
import { RETRY_SCHEDULE, WEBHOOK_EVENTS } from '../data/guidesData';
import { WEBHOOK_VERIFY_SNIPPETS } from '../utils/codeSnippets';
import { CodeBlock } from './CodeBlock';
import { WebhookSignatureTester } from './WebhookSignatureTester';

export function WebhooksSection() {
  const [lang, setLang] = useState<'node' | 'python' | 'go'>('node');

  return (
    <div className="space-y-12">
      <section className="space-y-3 pb-8 border-b border-slate-200 dark:border-slate-800">
        <h1 className="text-[30px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
          Webhooks &amp; Payment Verification
        </h1>
        <p className="text-[15px] leading-[1.65] text-slate-600 dark:text-slate-300 max-w-2xl">
          Earth Cash sends asynchronous POST requests whenever fiat deposits arrive, fail, underpay,
          or settle on-chain. Always verify the <code className="font-mono text-[13px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">EarthCash-Signature</code> header
          using raw request bytes before updating user balances.
        </p>
      </section>

      {/* Header Format & Replay Protection */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="space-y-3">
          <h2 className="text-[20px] font-semibold text-slate-900 dark:text-white">
            Signature Header Format
          </h2>
          <p className="text-[14.5px] leading-[1.6] text-slate-600 dark:text-slate-300">
            Each webhook includes a Unix timestamp and an HMAC-SHA256 hex digest computed over{' '}
            <code className="font-mono text-[13px]">{'{timestamp}.{raw_json_body}'}</code> using your
            endpoint&apos;s <code className="font-mono text-[13px]">whsec_</code> signing secret.
          </p>
          <CodeBlock
            code={`EarthCash-Signature: t=1767180000,v1=5257a869e7ecebeda32affa62cdca3fa51cad7e77a0e56ff536d0ce8e108d8bd\nContent-Type: application/json\nUser-Agent: EarthCash-Webhooks/2026-10-01`}
            label="Incoming HTTP Headers"
          />
        </div>

        <div className="space-y-3">
          <h2 className="text-[20px] font-semibold text-slate-900 dark:text-white">
            Delivery Guarantees &amp; Security Rules
          </h2>
          <ul className="space-y-2.5 text-[14.5px] leading-[1.6] text-slate-600 dark:text-slate-300 list-disc pl-5">
            <li>Respond with any <code className="font-mono text-[13px]">2xx</code> status within 5 seconds; process heavy work in a queue.</li>
            <li>Reject payloads whose <code className="font-mono text-[13px]">t</code> timestamp differs from server clock by more than 300 seconds.</li>
            <li>Deduplicate deliveries using <code className="font-mono text-[13px]">event_id</code> stored in a unique database column.</li>
            <li>Compare signatures with a constant-time equality check (<code className="font-mono text-[13px]">timingSafeEqual</code>).</li>
          </ul>
        </div>
      </section>

      {/* Live Interactive Signature Tester */}
      <WebhookSignatureTester />

      {/* Verification Handlers */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[20px] font-semibold text-slate-900 dark:text-white">
            Verification Handler Examples
          </h2>
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
            {(['node', 'python', 'go'] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLang(l)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  lang === l
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {l === 'node' ? 'Node.js / Express' : l === 'python' ? 'Python / FastAPI' : 'Go'}
              </button>
            ))}
          </div>
        </div>
        <CodeBlock
          code={WEBHOOK_VERIFY_SNIPPETS[lang]}
          label={`HMAC-SHA256 Webhook Receiver (${lang})`}
        />
      </section>

      {/* Event Catalog */}
      <section className="space-y-4">
        <h2 className="text-[20px] font-semibold text-slate-900 dark:text-white">
          Webhook Event Catalog
        </h2>
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-left border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-[12px] font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 whitespace-nowrap">Event Type</th>
                <th className="py-3 px-4 whitespace-nowrap">Order Status</th>
                <th className="py-3 px-4">When Fired</th>
                <th className="py-3 px-4">Recommended Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
              {WEBHOOK_EVENTS.map((ev) => (
                <tr key={ev.type} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-3 px-4 font-mono text-[12.5px] font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap">
                    {ev.type}
                  </td>
                  <td className="py-3 px-4 font-mono text-[12px] text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {ev.orderStatus}
                  </td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{ev.trigger}</td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-400 text-[13px]">
                    {ev.recommendedAction}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Retry Schedule */}
      <section className="space-y-4">
        <h2 className="text-[20px] font-semibold text-slate-900 dark:text-white">
          Webhook Retry &amp; Backoff Schedule
        </h2>
        <p className="text-[14.5px] text-slate-600 dark:text-slate-300">
          Non-2xx responses or timeouts (above 5 seconds) are automatically retried up to seven
          times over ~38.5 hours before moving to your dead-letter queue for manual replay.
        </p>
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg max-w-2xl">
          <table className="w-full text-left border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-[12px] font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-2.5 px-4">Delivery Attempt</th>
                <th className="py-2.5 px-4">Delay Before Retry</th>
                <th className="py-2.5 px-4 text-right">Cumulative Window</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80 tabular-nums">
              {RETRY_SCHEDULE.map((row) => (
                <tr key={row.attempt}>
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">{row.attempt}</td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{row.delay}</td>
                  <td className="py-2.5 px-4 text-right font-mono text-[12.5px] text-slate-700 dark:text-slate-300">
                    {row.window}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
