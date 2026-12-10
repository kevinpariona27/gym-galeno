import { lazy, Suspense } from 'react';
import { StaffPage } from './staff-page.js';

const Admin = lazy(() => import('./admin.js'));
const Trainer = lazy(() => import('./trainer.js'));
const Reception = lazy(() => import('./reception.js'));
const Dashboard = lazy(() => import('./staff-dashboard.js'));

const routes = {
  Admin: [['/resumen', 'Resumen'], ['/reception', 'Recepción'], ['/admin', 'Administración']],
  Reception: [['/reception', 'Recepción']],
  Trainer: [['/trainer', 'Entrenamiento']]
} as const;

export default function AppShell() {
  return <StaffPage routes={routes}>{({ role, staffId }, onSignedOut) => {
    const path = window.location.pathname;
    return <Suspense fallback={<p role="status">Cargando…</p>}>
      {path === '/admin' && <Admin currentStaffId={staffId} onSignedOut={onSignedOut} />}
      {path === '/resumen' && <Dashboard role="admin" onSignedOut={onSignedOut} />}
      {path === '/reception' && <Reception admin={role === 'Admin'} onSignedOut={onSignedOut} />}
      {path === '/trainer' && <Trainer onSignedOut={onSignedOut} />}
      {role !== 'Admin' && <details><summary>Mi panel</summary>
        <Dashboard role={role === 'Trainer' ? 'trainer' : 'reception'} onSignedOut={onSignedOut} />
      </details>}
    </Suspense>;
  }}</StaffPage>;
}
