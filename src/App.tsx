import { useEffect, useState } from 'react';
import { Loader2, Menu, Moon, Search, Sun, X } from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from './lib/firebase';
import { API_ENDPOINTS } from './data/apiSpec';
import { OverviewSection } from './components/OverviewSection';
import { UserFlowSection } from './components/UserFlowSection';
import { ApiReferenceSection } from './components/ApiReferenceSection';
import { WebhooksSection } from './components/WebhooksSection';
import { ErrorsAndGuideSection } from './components/ErrorsAndGuideSection';
import { SearchModal } from './components/SearchModal';
import { SignInView } from './components/SignInView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  TabWorkspaceBar,
  insertTabNextRight,
  type WorkspaceSectionId,
  type WorkspaceTab,
} from './components/TabWorkspaceBar';

type SectionId = WorkspaceSectionId;
type ViewMode = 'docs' | 'signin' | 'dashboard';

const SECTION_LABELS: Record<SectionId, string> = {
  overview: 'Earth Cash API Docs',
  flow: 'User Flow Guide',
  api: 'API Reference',
  webhooks: 'Webhooks Guide',
  errors: 'Error Matrix',
  identity: 'World ID & ERC-4337',
};

const INITIAL_TABS: WorkspaceTab[] = [
  {
    id: 'tab-docs-home',
    title: 'Earth Cash API Docs',
    kind: 'doc',
    section: 'overview',
    pinned: true,
  },
];

const TOP_NAV: { id: SectionId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'flow', label: 'User Flow' },
  { id: 'api', label: 'API Reference' },
  { id: 'webhooks', label: 'Webhooks' },
  { id: 'errors', label: 'Errors' },
];

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>('docs');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [section, setSection] = useState<SectionId>('overview');
  const [selectedEndpointId, setSelectedEndpointId] = useState<string>('create-order');
  const [tabs, setTabs] = useState<WorkspaceTab[]>(INITIAL_TABS);
  const [activeTabId, setActiveTabId] = useState<string>(INITIAL_TABS[0].id);
  const [closedTabs, setClosedTabs] = useState<WorkspaceTab[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('earthcash-theme') === 'dark';
  });

  const docsUrl = typeof window !== 'undefined' ? window.location.origin : 'https://earth-ramp-hub.ai.studio';

  const makeTabId = () => `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const openDocTabNextRight = (targetSection: SectionId = 'overview', endpointId?: string) => {
    const endpoint = endpointId ? API_ENDPOINTS.find((ep) => ep.id === endpointId) : undefined;
    const title = endpoint ? `${endpoint.method} ${endpoint.path.replace('/api/v1', '')}` : SECTION_LABELS[targetSection];
    const newTab: WorkspaceTab = {
      id: makeTabId(),
      title,
      kind: 'doc',
      section: targetSection,
      endpointId: endpointId ?? selectedEndpointId,
      pinned: false,
    };
    setTabs((prev) => insertTabNextRight(prev, activeTabId, newTab));
    setActiveTabId(newTab.id);
    setSection(targetSection);
    if (endpointId) setSelectedEndpointId(endpointId);
    setViewMode('docs');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openDashboardTabNextRight = () => {
    const existing = tabs.find((t) => t.kind === 'dashboard');
    if (existing) {
      setActiveTabId(existing.id);
    } else {
      const dashTab: WorkspaceTab = {
        id: makeTabId(),
        title: 'Sandbox / Live Console',
        kind: 'dashboard',
        pinned: false,
      };
      setTabs((prev) => insertTabNextRight(prev, activeTabId, dashTab));
      setActiveTabId(dashTab.id);
    }
    setViewMode('dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectTab = (tabId: string) => {
    const found = tabs.find((t) => t.id === tabId);
    if (!found) return;
    setActiveTabId(found.id);
    if (found.kind === 'dashboard') {
      setViewMode(user ? 'dashboard' : 'signin');
    } else {
      setViewMode('docs');
      if (found.section) setSection(found.section);
      if (found.endpointId) setSelectedEndpointId(found.endpointId);
    }
  };

  const handleTogglePin = (tabId: string) => {
    setTabs((prev) => {
      const next = prev.map((t) => (t.id === tabId ? { ...t, pinned: !t.pinned } : t));
      const pinned = next.filter((t) => t.pinned);
      const unpinned = next.filter((t) => !t.pinned);
      return [...pinned, ...unpinned];
    });
  };

  const handleCloseTab = (tabId: string) => {
    setTabs((prev) => {
      if (prev.length <= 1) return prev;
      const idx = prev.findIndex((t) => t.id === tabId);
      if (idx === -1) return prev;
      const closing = prev[idx];
      setClosedTabs((closed) => [closing, ...closed].slice(0, 12));
      const remaining = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId) {
        const fallback = remaining[Math.min(idx, remaining.length - 1)];
        setActiveTabId(fallback.id);
        if (fallback.kind === 'dashboard') {
          setViewMode(user ? 'dashboard' : 'signin');
        } else {
          setViewMode('docs');
          if (fallback.section) setSection(fallback.section);
          if (fallback.endpointId) setSelectedEndpointId(fallback.endpointId);
        }
      }
      return remaining;
    });
  };

  const handleRestoreClosed = () => {
    if (closedTabs.length === 0) return;
    const [last, ...rest] = closedTabs;
    setClosedTabs(rest);
    setTabs((prev) => insertTabNextRight(prev, activeTabId, last));
    setActiveTabId(last.id);
    if (last.kind === 'dashboard') {
      setViewMode(user ? 'dashboard' : 'signin');
    } else {
      setViewMode('docs');
      if (last.section) setSection(last.section);
      if (last.endpointId) setSelectedEndpointId(last.endpointId);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser) {
        setViewMode((prev) => {
          if (prev === 'signin') {
            setTabs((cur) => {
              if (cur.some((t) => t.kind === 'dashboard')) {
                const ex = cur.find((t) => t.kind === 'dashboard')!;
                setActiveTabId(ex.id);
                return cur;
              }
              const dashTab: WorkspaceTab = {
                id: `tab-dash-${Date.now()}`,
                title: 'Sandbox / Live Console',
                kind: 'dashboard',
                pinned: false,
              };
              setActiveTabId(dashTab.id);
              return insertTabNextRight(cur, cur[0]?.id ?? '', dashTab);
            });
            return 'dashboard';
          }
          return prev;
        });
      } else {
        setViewMode((prev) => (prev === 'dashboard' ? 'signin' : prev));
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('earthcash-theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('earthcash-theme', 'light');
    }
  }, [darkMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (viewMode === 'docs' && (e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        handleRestoreClosed();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleNavigate = (target: SectionId | string, endpointId?: string) => {
    const sec = target as SectionId;
    const currentTab = tabs.find((t) => t.id === activeTabId);
    // If active tab is pinned or dashboard, open docs in a new tab directly to the right!
    if (!currentTab || currentTab.pinned || currentTab.kind === 'dashboard') {
      openDocTabNextRight(sec, endpointId);
      return;
    }
    const endpoint = endpointId ? API_ENDPOINTS.find((ep) => ep.id === endpointId) : undefined;
    const title = endpoint ? `${endpoint.method} ${endpoint.path.replace('/api/v1', '')}` : SECTION_LABELS[sec];
    setTabs((prev) =>
      prev.map((t) =>
        t.id === currentTab.id
          ? { ...t, title, section: sec, endpointId: endpointId ?? t.endpointId }
          : t
      )
    );
    setViewMode('docs');
    setSection(sec);
    if (endpointId) {
      setSelectedEndpointId(endpointId);
    }
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenSandbox = () => {
    if (!authReady) return;
    setMobileMenuOpen(false);
    if (user) {
      openDashboardTabNextRight();
    } else {
      setViewMode('signin');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const tabBarElement = (
    <TabWorkspaceBar
      tabs={tabs}
      activeTabId={activeTabId}
      closedCount={closedTabs.length}
      docsUrl={docsUrl}
      onSelectTab={handleSelectTab}
      onNewDocsTabNextRight={() => openDocTabNextRight('overview')}
      onCloseTab={handleCloseTab}
      onTogglePin={handleTogglePin}
      onRestoreClosed={handleRestoreClosed}
    />
  );

  if (viewMode === 'signin') {
    return (
      <ErrorBoundary>
        {!authReady ? (
          <div className="min-h-screen bg-white dark:bg-[#0B1117] flex items-center justify-center gap-3 text-slate-600 dark:text-slate-300 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-teal-700 dark:text-teal-400" />
            <span>Checking session...</span>
          </div>
        ) : (
          <SignInView
            onBackToDocs={() => setViewMode('docs')}
            onSignedIn={() => openDashboardTabNextRight()}
          />
        )}
      </ErrorBoundary>
    );
  }

  if (viewMode === 'dashboard') {
    return (
      <ErrorBoundary>
        {!authReady ? (
          <div className="min-h-screen bg-white dark:bg-[#0B1117] flex items-center justify-center gap-3 text-slate-600 dark:text-slate-300 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-teal-700 dark:text-teal-400" />
            <span>Loading dashboard...</span>
          </div>
        ) : user ? (
          <DashboardView
            user={user}
            darkMode={darkMode}
            onToggleTheme={() => setDarkMode((d) => !d)}
            onOpenDocs={() => openDocTabNextRight('overview')}
            onSignedOut={() => {
              setTabs((prev) => prev.filter((t) => t.kind !== 'dashboard'));
              setActiveTabId(INITIAL_TABS[0].id);
              setViewMode('docs');
            }}
            tabBar={tabBarElement}
          />
        ) : (
          <SignInView
            onBackToDocs={() => setViewMode('docs')}
            onSignedIn={() => openDashboardTabNextRight()}
          />
        )}
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
    <div className="min-h-screen flex flex-col bg-white dark:bg-[#0B1117] text-slate-900 dark:text-slate-100">
      {/* Top Bar: strict 3-zone contract */}
      <header className="sticky top-0 z-40 h-14 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B1117]/95 backdrop-blur-sm">
        <div className="h-full max-w-[1440px] mx-auto px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden p-1.5 -ml-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Toggle documentation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('overview')}
              className="text-[17px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
              style={{ fontFamily: 'Plus Jakarta Sans, sans-serif' }}
            >
              Earth Cash
            </button>
          </div>

          {/* Zone 2: 5 concise single-line text nav links */}
          <nav className="hidden md:flex items-center gap-6 text-[13.5px] font-medium">
            {TOP_NAV.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? 'text-teal-700 dark:text-teal-400 border-teal-700 dark:border-teal-400'
                      : 'text-slate-600 dark:text-slate-400 border-transparent hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleOpenSandbox}
              disabled={!authReady}
              className="px-4 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 text-white dark:text-slate-950 text-[12.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {user ? 'Open Dashboard' : 'Sandbox'}
            </button>
          </div>
        </div>
      </header>

      {tabBarElement}

      {/* Main Workspace: Sidebar + Content */}
      <div className="flex-1 w-full max-w-[1440px] mx-auto flex relative">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex flex-col w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 sticky top-14 h-[calc(100vh-6rem)]">
          <div className="p-4 border-b border-slate-200/80 dark:border-slate-800/80">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-900/70 text-[12.5px] text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Search className="w-3.5 h-3.5" />
                <span>Search docs...</span>
              </span>
              <kbd className="font-mono text-[10.5px] text-slate-400">⌘K</kbd>
            </button>
          </div>

          <div className="docs-scroll flex-1 overflow-y-auto px-3 py-5 space-y-6 text-[13px]">
            <div className="space-y-1">
              <div className="px-2.5 pb-1.5 text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">
                Documentation
              </div>
              {[
                { id: 'overview' as const, label: 'Overview & Rails' },
                { id: 'flow' as const, label: 'Step-by-Step User Flow' },
                { id: 'identity' as const, label: 'World ID & ERC-4337' },
                { id: 'webhooks' as const, label: 'Webhooks & Signatures' },
                { id: 'errors' as const, label: 'Error Handling & Retries' },
              ].map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleNavigate(link.id)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                    section === link.id
                      ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  {link.label}
                </button>
              ))}
            </div>

            <div className="space-y-1">
              <div className="px-2.5 pb-1.5 text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">
                Endpoints
              </div>
              {API_ENDPOINTS.map((ep) => {
                const active = section === 'api' && selectedEndpointId === ep.id;
                return (
                  <button
                    key={ep.id}
                    type="button"
                    onClick={() => handleNavigate('api', ep.id)}
                    className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span
                      className={`font-mono text-[10px] font-semibold w-8 shrink-0 ${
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

          <div className="p-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-md text-[12.5px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
            >
              <span>{darkMode ? 'Light Theme' : 'Dark Theme'}</span>
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </aside>

        {/* Mobile Slide-Down Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-x-0 top-14 z-30 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1117] px-4 py-4 space-y-4 shadow-xl max-h-[80vh] overflow-y-auto">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setSearchOpen(true);
                }}
                className="flex-1 flex items-center gap-2 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400"
              >
                <Search className="w-3.5 h-3.5" />
                Search docs...
              </button>
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                aria-label="Toggle theme"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-sm">
              {[
                { id: 'overview' as const, label: 'Overview' },
                { id: 'flow' as const, label: 'User Flow' },
                { id: 'api' as const, label: 'API Reference' },
                { id: 'identity' as const, label: 'World ID Guide' },
                { id: 'webhooks' as const, label: 'Webhooks' },
                { id: 'errors' as const, label: 'Errors' },
              ].map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleNavigate(link.id)}
                  className={`px-3 py-2 rounded-md text-left ${
                    section === link.id
                      ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {link.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 px-5 sm:px-8 lg:px-12 py-10">
          <div className="max-w-[1080px] mx-auto">
            {section === 'overview' && <OverviewSection onNavigate={handleNavigate} />}
            {section === 'flow' && <UserFlowSection />}
            {section === 'api' && (
              <ApiReferenceSection
                selectedEndpointId={selectedEndpointId}
                onSelectEndpoint={setSelectedEndpointId}
              />
            )}
            {section === 'webhooks' && <WebhooksSection />}
            {section === 'errors' && <ErrorsAndGuideSection mode="errors" />}
            {section === 'identity' && <ErrorsAndGuideSection mode="identity" />}
          </div>

          {/* Quiet Footer */}
          <footer className="max-w-[1080px] mx-auto mt-20 pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-[12.5px] text-slate-500 dark:text-slate-400">
            <div>Earth Cash On-Ramp Developer Documentation · USD &amp; NGN Rails</div>
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => handleNavigate('identity')}
                className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                World ID &amp; ERC-4337 Reference
              </button>
              <a
                href="/assets/aistudio/764602853-Worldcoin-Whitepaper_720a3432.pdf"
                target="_blank"
                rel="noreferrer"
                className="hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                Attached Whitepaper (PDF)
              </a>
            </div>
          </footer>
        </main>
      </div>

      <SearchModal open={searchOpen} onClose={() => setSearchOpen(false)} onNavigate={handleNavigate} />
    </div>
    </ErrorBoundary>
  );
}
