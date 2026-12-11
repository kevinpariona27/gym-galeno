import { lazy, Suspense, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';

// Each page loads only its own code.
const Home = lazy(() => import('./home.js'));
const MemberApp = lazy(() => import('./member-app.js'));
const AppShell = lazy(() => import('./app-shell.js'));
const pages: Partial<Record<string, ComponentType>> = {
  '/': Home,
  '/inicio': Home,
  '/api-docs': lazy(() => import('./api-docs.js')),
  '/socios': MemberApp,
  '/staff': AppShell,
  '/resumen': AppShell,
  '/reception': AppShell,
  '/trainer': AppShell,
  '/admin': AppShell,
  '/clave': lazy(() => import('./staff-access.js')),
  ...(import.meta.env.DEV ? { '/estilos': lazy(() => import('./style-guide.js')) } : {})
};
const Page = pages[window.location.pathname] ?? MemberApp;
createRoot(document.getElementById('root')!).render(<Suspense><Page /></Suspense>);
