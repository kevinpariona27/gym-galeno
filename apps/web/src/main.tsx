import { lazy, Suspense, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';

// Each page loads only its own code.
const pages: Partial<Record<string, ComponentType>> = {
  '/staff': lazy(() => import('./staff-dashboard.js')),
  '/reception': lazy(() => import('./reception.js')),
  '/trainer': lazy(() => import('./trainer.js')),
  '/admin': lazy(() => import('./admin.js')),
  '/clave': lazy(() => import('./staff-access.js')),
  '/inicio': lazy(() => import('./home.js')),
  ...(import.meta.env.DEV ? { '/estilos': lazy(() => import('./style-guide.js')) } : {})
};
const MemberApp = lazy(() => import('./member-app.js'));
const Page = pages[window.location.pathname] ?? MemberApp;
createRoot(document.getElementById('root')!).render(<Suspense><Page /></Suspense>);
