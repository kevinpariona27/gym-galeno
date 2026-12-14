# Synthetic Worker alert email rehearsal — issue #53

This local operator command checks whether the built Worker produces two synthetic alerts and submits one batch to the Resend testing sender. It does not deploy a Worker, use staging, set a production latency threshold, or expose an alert endpoint.

## Owner prerequisites

Use a Resend Free account you control. With [the testing sender](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain), the destination must be the email associated with that Resend account. Set `GYM_ALERT_TEST_INBOX` and a restricted sending key in `RESEND_API_KEY` in your local environment through your secure secret handling process. Never place these values in source, arguments, issue comments, or chat. No domain change is needed for that inbox.

## Run

```sh
npm run build
node scripts/synthetic-worker-alert-mail.mjs --help
node --test --test-concurrency=1 tests/local-worker-alerts.test.mjs tests/synthetic-worker-alert-mail.test.mjs
```

The automated tests use a fake transport and do not send email. After the operator intentionally approves the single synthetic send, run:

```sh
node scripts/synthetic-worker-alert-mail.mjs --send
```

Only exact `--send` may make an external request. The command submits one batch with two fixed subjects: `Gym Galeno synthetic alert: Worker error` and `Gym Galeno synthetic alert: Worker latency`. It uses the [local observation fixture](issue-130-local-worker-alerts.md) and emits only alert types and a fixed result, not the recipient, credentials, request data, or provider response. No automatic retry occurs. If acceptance is uncertain, check the inbox before deciding whether to repeat.

**Acceptance still pending:** Record actual receipt of both subjects and their test timestamps without exposing the inbox address or message IDs. Provider acceptance alone does not prove receipt.
