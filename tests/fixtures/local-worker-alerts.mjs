import worker from '../../apps/api/dist/worker.mjs';

export const LATENCY_THRESHOLD_MS = 100;

export function createLocalWorkerAlertsFixture({ now }) {
  const notifications = [];
  return {
    notifications,
    async fetch(request, env) {
      const started = now();
      const response = await worker.fetch(request, env);
      const elapsedMs = now() - started;
      const type = response.status === 500 ? 'error'
        : response.ok && elapsedMs > LATENCY_THRESHOLD_MS ? 'latency' : null;
      if (type) {
        const notification = { type };
        notifications.push(notification);
        console.log(JSON.stringify(notification));
      }
      return response;
    }
  };
}
