import { useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  LayoutDashboard,
  Pin,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';

export type WorkspaceSectionId = 'overview' | 'flow' | 'api' | 'webhooks' | 'errors' | 'identity';

export interface WorkspaceTab {
  id: string;
  title: string;
  kind: 'doc' | 'dashboard';
  section?: WorkspaceSectionId;
  endpointId?: string;
  pinned?: boolean;
}

/**
 * Implements OpenTabNextRightToCurrent placement rules:
 * - If the current tab is pinned, insert immediately after the last pinned tab.
 * - Otherwise, insert immediately to the right of the current active tab.
 */
export function insertTabNextRight(
  tabs: WorkspaceTab[],
  activeTabId: string,
  newTab: WorkspaceTab
): WorkspaceTab[] {
  if (tabs.length === 0) {
    return [newTab];
  }
  const activeIdx = tabs.findIndex((t) => t.id === activeTabId);
  if (activeIdx === -1) {
    return [...tabs, newTab];
  }
  const activeTab = tabs[activeIdx];
  let insertIdx = activeIdx + 1;

  if (activeTab.pinned) {
    let lastPinnedIdx = activeIdx;
    for (let i = 0; i < tabs.length; i += 1) {
      if (tabs[i].pinned) {
        lastPinnedIdx = i;
      }
    }
    insertIdx = lastPinnedIdx + 1;
  }

  return [...tabs.slice(0, insertIdx), newTab, ...tabs.slice(insertIdx)];
}

export function buildExtensionFiles(docsUrl: string) {
  const manifest = {
    manifest_version: 3,
    name: 'Earth Cash — Open Tab Next Right To Current',
    version: '1.0.0',
    description:
      'Opens new tabs immediately to the right of the active tab (or after the last pinned tab) and launches Earth Cash API Docs next to your current tab.',
    permissions: ['tabs'],
    background: {
      service_worker: 'background.js',
    },
    action: {
      default_title: 'Open Earth Cash API Docs next to current tab',
    },
  };

  const backgroundJs = `// OpenTabNextRightToCurrent + Earth Cash API Docs Launcher (Manifest V3)
// Inspired by https://github.com/k08045kk/OpenTabNextRightToCurrent
const EARTH_CASH_DOCS_URL = ${JSON.stringify(docsUrl)};

let lastActiveTabByWindow = new Map();

chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  lastActiveTabByWindow.set(windowId, tabId);
});

async function getTargetIndex(windowId) {
  const activeTabId = lastActiveTabByWindow.get(windowId);
  if (!activeTabId) {
    const [active] = await chrome.tabs.query({ active: true, windowId });
    if (!active) return undefined;
    return computeRightIndex(active, windowId);
  }
  try {
    const active = await chrome.tabs.get(activeTabId);
    return computeRightIndex(active, windowId);
  } catch {
    const [active] = await chrome.tabs.query({ active: true, windowId });
    if (!active) return undefined;
    return computeRightIndex(active, windowId);
  }
}

async function computeRightIndex(activeTab, windowId) {
  if (activeTab.pinned) {
    const pinnedTabs = await chrome.tabs.query({ windowId, pinned: true });
    const lastPinnedIndex = pinnedTabs.reduce((max, t) => Math.max(max, t.index), activeTab.index);
    return lastPinnedIndex + 1;
  }
  return activeTab.index + 1;
}

// Move newly created tabs immediately to the right of the current tab
chrome.tabs.onCreated.addListener(async (tab) => {
  if (typeof tab.id !== 'number' || typeof tab.windowId !== 'number') return;
  const targetIndex = await getTargetIndex(tab.windowId);
  if (typeof targetIndex === 'number' && tab.index !== targetIndex) {
    try {
      await chrome.tabs.move(tab.id, { index: targetIndex });
    } catch {
      // Ignore if tab is already closed or dragged
    }
  }
});

// Clicking the extension toolbar icon opens Earth Cash API Docs immediately right of the current tab
chrome.action.onClicked.addListener(async (currentTab) => {
  const windowId = currentTab.windowId;
  const targetIndex = await computeRightIndex(currentTab, windowId);
  await chrome.tabs.create({
    url: EARTH_CASH_DOCS_URL,
    windowId,
    index: targetIndex,
    active: true,
  });
});
`;

  return {
    manifestJson: JSON.stringify(manifest, null, 2),
    backgroundJs,
  };
}

interface TabWorkspaceBarProps {
  tabs: WorkspaceTab[];
  activeTabId: string;
  closedCount: number;
  docsUrl: string;
  onSelectTab: (tabId: string) => void;
  onNewDocsTabNextRight: () => void;
  onCloseTab: (tabId: string) => void;
  onTogglePin: (tabId: string) => void;
  onRestoreClosed: () => void;
}

export function TabWorkspaceBar({
  tabs,
  activeTabId,
  closedCount,
  docsUrl,
  onSelectTab,
  onNewDocsTabNextRight,
  onCloseTab,
  onTogglePin,
  onRestoreClosed,
}: TabWorkspaceBarProps) {
  const [extOpen, setExtOpen] = useState(false);
  const [copiedFile, setCopiedFile] = useState<string | null>(null);

  const { manifestJson, backgroundJs } = buildExtensionFiles(docsUrl);

  const triggerDownload = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedFile(id);
      setTimeout(() => setCopiedFile((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      setCopiedFile(null);
    }
  };

  return (
    <>
      <div
        className="h-10 border-b border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-[#0D141E] px-2 sm:px-4 flex items-center gap-1.5 overflow-x-auto"
        role="tablist"
        aria-label="Open tabs (OpenTabNextRightToCurrent)"
      >
        <div className="flex items-center gap-1 min-w-0">
          {tabs.map((tab) => {
            const active = tab.id === activeTabId;
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={active}
                onClick={() => onSelectTab(tab.id)}
                className={`group flex items-center gap-1.5 h-8 px-2.5 rounded-t-md border-x border-t text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-white dark:bg-[#0B1117] border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
                    : 'bg-transparent border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.pinned ? (
                  <Pin className="w-3 h-3 text-teal-700 dark:text-teal-400 shrink-0" />
                ) : tab.kind === 'dashboard' ? (
                  <LayoutDashboard className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                ) : (
                  <BookOpen className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                )}

                <span className="max-w-[165px] truncate">{tab.title}</span>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePin(tab.id);
                  }}
                  title={tab.pinned ? 'Unpin tab' : 'Pin tab'}
                  className="p-0.5 rounded opacity-50 group-hover:opacity-100 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 cursor-pointer"
                  aria-label={tab.pinned ? `Unpin ${tab.title}` : `Pin ${tab.title}`}
                >
                  <Pin className="w-2.5 h-2.5" />
                </button>

                {!tab.pinned && tabs.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(tab.id);
                    }}
                    title="Close tab"
                    className="p-0.5 rounded opacity-60 group-hover:opacity-100 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    aria-label={`Close ${tab.title}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* + Button: opens Earth Cash API Docs immediately to the right of the current tab */}
        <button
          type="button"
          onClick={onNewDocsTabNextRight}
          title="Open Earth Cash API Docs in a new tab right next to current"
          className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11.5px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">API Doc Tab</span>
        </button>

        <div className="flex-1" />

        {closedCount > 0 && (
          <button
            type="button"
            onClick={onRestoreClosed}
            title="Restore last closed tab"
            className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11.5px] font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span className="hidden md:inline">Restore ({closedCount})</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setExtOpen(true)}
          title="Download Chrome Extension (OpenTabNextRightToCurrent)"
          className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3 h-3" />
          <span>Chrome Extension</span>
        </button>
      </div>

      {extOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setExtOpen(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1722] p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-[18px] font-bold text-slate-900 dark:text-white">
                  OpenTabNextRightToCurrent · Chrome Extension
                </h2>
                <p className="text-[13px] text-slate-600 dark:text-slate-300">
                  Built from the{' '}
                  <a
                    href="https://github.com/k08045kk/OpenTabNextRightToCurrent"
                    target="_blank"
                    rel="noreferrer"
                    className="text-teal-700 dark:text-teal-400 underline"
                  >
                    k08045kk/OpenTabNextRightToCurrent
                  </a>{' '}
                  behavior: new tabs always open directly to the right of your active tab (or after
                  the last pinned tab), and clicking the extension icon opens{' '}
                  <strong>Earth Cash API Docs</strong> right next to your current tab.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExtOpen(false)}
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close extension modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => triggerDownload('manifest.json', manifestJson, 'application/json')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download manifest.json
              </button>
              <button
                type="button"
                onClick={() => triggerDownload('background.js', backgroundJs, 'application/javascript')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download background.js
              </button>
            </div>

            <div className="space-y-3">
              <div className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">
                Load in Chrome / Edge / Brave (Developer Mode)
              </div>
              <ol className="list-decimal list-inside space-y-1 text-[12.5px] text-slate-600 dark:text-slate-300">
                <li>Save both downloaded files into a new folder (e.g., <code>earth-cash-tab-ext</code>).</li>
                <li>Open <code>chrome://extensions</code> and enable <strong>Developer mode</strong>.</li>
                <li>Click <strong>Load unpacked</strong> and select that folder.</li>
                <li>
                  Click the extension icon anytime to open <strong>Earth Cash API Docs</strong> right
                  next to your current tab.
                </li>
              </ol>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-[12px] font-mono text-slate-600 dark:text-slate-400">
                <span>manifest.json</span>
                <button
                  type="button"
                  onClick={() => handleCopy('manifest', manifestJson)}
                  className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 cursor-pointer"
                >
                  {copiedFile === 'manifest' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedFile === 'manifest' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 font-mono text-[11.5px] overflow-x-auto max-h-40">
                {manifestJson}
              </pre>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-[12px] font-mono text-slate-600 dark:text-slate-400">
                <span>background.js</span>
                <button
                  type="button"
                  onClick={() => handleCopy('bg', backgroundJs)}
                  className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 cursor-pointer"
                >
                  {copiedFile === 'bg' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedFile === 'bg' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 font-mono text-[11.5px] overflow-x-auto max-h-52">
                {backgroundJs}
              </pre>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
