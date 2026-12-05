import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, useLocation } from 'react-router';
import './styles.css';
import { DiagnosticsPanel, ShellErrorBoundary } from './ShellDiagnostics';
import './touch.css';
import { installPageZoomGuard } from './lib/page-zoom-guard';

if (!/^\/docs(?:\/|$)/.test(window.location.pathname)) installPageZoomGuard();

const App = lazy(() => import('./App').then((module) => ({ default: module.App })));
const DebianPage = lazy(() => import('./DebianPage'));
const DocsPlayground = lazy(() => import('./docs/DocsPlayground').then(module => ({ default: module.DocsPlayground })));
const AiStudio = lazy(() => import('./docs/AiStudio').then(module => ({ default: module.AiStudio })));
const ExtractorStudio = lazy(() => import('./docs/ExtractorStudio').then(module => ({ default: module.ExtractorStudio })));
const TouchTerminal = lazy(() => import('./TouchTerminal').then((module) => ({ default: module.TouchTerminal })));

function RoutedDiagnostics() {
  const { pathname } = useLocation();
  return /^\/docs(?:\/|$)/.test(pathname) ? null : <DiagnosticsPanel />;
}

function RoutedApp() {
  const { pathname } = useLocation();
  return (
    <Suspense fallback={<div role="status" className="touch-empty" style={{ minHeight: '100dvh' }}>Carregando ShellConductor…</div>}>
      {pathname.replace(/\/$/, '') === '/docs/studio/ai' ? <AiStudio /> : pathname.replace(/\/$/, '') === '/docs/extractor' ? <ExtractorStudio /> : (pathname === '/docs' || pathname.startsWith('/docs/')) ? <DocsPlayground /> : pathname === '/debian' || pathname === '/debian/' ? <DebianPage /> : pathname === '/touch' || pathname === '/extension' ? <TouchTerminal /> : <App />}
    </Suspense>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ShellErrorBoundary>
    <BrowserRouter>
      <RoutedApp />
      <RoutedDiagnostics />
    </BrowserRouter>
    </ShellErrorBoundary>
  </React.StrictMode>,
);
