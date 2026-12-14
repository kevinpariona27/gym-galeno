import { pathToFileURL } from 'node:url';

const usage = 'Usage: node scripts/synthetic-worker-alert-mail.mjs --send';
const help = usage + '\nSends only two synthetic alerts to the Resend account owner inbox. Set RESEND_API_KEY and GYM_ALERT_TEST_INBOX locally. No automatic retries.';

export async function runSyntheticAlertMail(args, env, send = fetch) {
  if (args.length === 1 && args[0] === '--help') return { status: 0, message: help };
  if (args.length !== 1 || args[0] !== '--send') return { status: 1, message: usage };

  const key = env.RESEND_API_KEY;
  const to = env.GYM_ALERT_TEST_INBOX;
  if (!key || !/^\S+$/.test(key) || !to || !/^[^\s@,<>;]+@[^\s@,<>;]+\.[^\s@,<>;]+$/.test(to)) {
    return { status: 1, message: 'Set RESEND_API_KEY and one GYM_ALERT_TEST_INBOX locally.' };
  }

  try {
    const { createLocalWorkerAlertsFixture, LATENCY_THRESHOLD_MS } = await import('../tests/fixtures/local-worker-alerts.mjs');
    let clock = 0;
    const fixture = createLocalWorkerAlertsFixture({ now: () => clock });
    const catalog = () => new Request('http://fixture.invalid/api/v1/plans');
    const error = await fixture.fetch(catalog(), { DB: { prepare: () => { throw new Error('Synthetic catalog fault'); } } });
    const slow = await fixture.fetch(catalog(), { DB: { prepare: () => ({
      async all() {
        clock += LATENCY_THRESHOLD_MS + 1;
        return { results: [
          { code: 'daily', base_price_centimos: 700 },
          { code: 'traveler', base_price_centimos: 3000 },
          { code: 'monthly', base_price_centimos: 7000 }
        ] };
      }
    }) } });
    if (error.status !== 500 || slow.status !== 200 || fixture.notifications.length !== 2 ||
      fixture.notifications[0].type !== 'error' || fixture.notifications[1].type !== 'latency') {
      return { status: 1, message: 'Synthetic Worker did not produce both expected alerts. Nothing sent.' };
    }
  } catch {
    return { status: 1, message: 'Synthetic rehearsal failed. Run npm run build before trying again. Nothing sent.' };
  }

  const messages = [
    { subject: 'Gym Galeno synthetic alert: Worker error', text: 'The local synthetic Worker returned a controlled error.' },
    { subject: 'Gym Galeno synthetic alert: Worker latency', text: 'The local synthetic Worker exceeded the fixture latency threshold.' }
  ].map(message => ({ from: 'onboarding@resend.dev', to: [to], ...message }));

  try {
    const response = await send('https://api.resend.com/emails/batch', {
      method: 'POST',
      redirect: 'error',
      headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify(messages)
    });
    if (response.ok) {
      const { data } = await response.json();
      if (Array.isArray(data) && data.length === 2 && data.every(item => typeof item?.id === 'string' && item.id) &&
        data[0].id !== data[1].id) {
        return { status: 0, message: 'Resend accepted two synthetic alerts. Inbox delivery is not verified.' };
      }
    }
  } catch {
    // Do not print transport errors or the provider body.
  }
  return { status: 1, message: 'Resend did not confirm both alerts. Check the approved inbox before repeating.' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { status, message } = await runSyntheticAlertMail(process.argv.slice(2), process.env);
  if (status === 0) console.log(message);
  else console.error(message);
  process.exitCode = status;
}
