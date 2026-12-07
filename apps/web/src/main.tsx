import { lazy, Suspense, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';

// Every page loads only its own styles: the older screens style bare elements, the new ones use Tailwind.
const pages: Partial<Record<string, ComponentType>> = {
  '/staff': lazy(() => import('./staff-dashboard.js')),
  '/reception': lazy(() => import('./reception.js')),
  '/inicio': lazy(() => import('./home.js')),
  ...(import.meta.env.DEV ? { '/estilos': lazy(() => import('./style-guide.js')) } : {})
};
const MemberApp = lazy(() => import('./member-app.js'));
const Page = pages[window.location.pathname] ?? MemberApp;
createRoot(document.getElementById('root')!).render(<Suspense><Page /></Suspense>);
