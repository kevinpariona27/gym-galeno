import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { runSyntheticAlertMail } from '../scripts/synthetic-worker-alert-mail.mjs';

const env = { GYM_ALERT_TEST_INBOX: 'synthetic-owner@example.test', RESEND_API_KEY: 'synthetic-not-a-key' };
const usage = 'Usage: node scripts/synthetic-worker-alert-mail.mjs --send';

test('the command requires exact send opt-in and supplies help without sending', () => {
  for (const [args, status] of [[[], 1], [['--send', 'other'], 1], [['--help'], 0]]) {
    const result = spawnSync(process.execPath, ['scripts/synthetic-worker-alert-mail.mjs', ...args], {
      encoding: 'utf8', env: {}
    });
    assert.equal(result.status, status);
    assert.equal(result.stderr, status ? usage + '\n' : '');
    assert.equal(result.stdout, status ? '' : usage + '\nSends only two synthetic alerts to the Resend account owner inbox. Set RESEND_API_KEY and GYM_ALERT_TEST_INBOX locally. No automatic retries.\n');
  }
});

test('missing credentials or multiple recipients stop before the transport', async () => {
  for (const input of [{ GYM_ALERT_TEST_INBOX: env.GYM_ALERT_TEST_INBOX }, { ...env, GYM_ALERT_TEST_INBOX: 'one@example.test,two@example.test' }]) {
    const result = await runSyntheticAlertMail(['--send'], input, () => assert.fail('unexpected transport call'));
    assert.deepEqual(result, { status: 1, message: 'Set RESEND_API_KEY and one GYM_ALERT_TEST_INBOX locally.' });
  }
});

test('the local Worker yields one batch of two distinct synthetic emails to the single owner inbox', async () => {
  const calls = [];
  const result = await runSyntheticAlertMail(['--send'], env, async (url, options) => {
    calls.push({ url, ...options, body: JSON.parse(options.body) });
    return Response.json({ data: [{ id: 'synthetic-error' }, { id: 'synthetic-latency' }] });
  });
  assert.deepEqual(calls, [{
    url: 'https://api.resend.com/emails/batch',
    method: 'POST',
    redirect: 'error',
    headers: { authorization: 'Bearer synthetic-not-a-key', 'content-type': 'application/json' },
    body: [
      { from: 'onboarding@resend.dev', to: ['synthetic-owner@example.test'], subject: 'Gym Galeno synthetic alert: Worker error', text: 'The local synthetic Worker returned a controlled error.' },
      { from: 'onboarding@resend.dev', to: ['synthetic-owner@example.test'], subject: 'Gym Galeno synthetic alert: Worker latency', text: 'The local synthetic Worker exceeded the fixture latency threshold.' }
    ]
  }]);
  assert.deepEqual(result, { status: 0, message: 'Resend accepted two synthetic alerts. Inbox delivery is not verified.' });
});

test('an incomplete provider response is reported without leaking its body or resending', async () => {
  let sent = 0;
  const result = await runSyntheticAlertMail(['--send'], env, async () => {
    sent++;
    return Response.json({ data: [{ id: 'synthetic-provider-detail' }], detail: env.RESEND_API_KEY });
  });
  assert.equal(sent, 1);
  assert.deepEqual(result, { status: 1, message: 'Resend did not confirm both alerts. Check the approved inbox before repeating.' });
});
