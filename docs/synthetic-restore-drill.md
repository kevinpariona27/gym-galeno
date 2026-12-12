# Local D1 and R2 restore drill

The drill restores a fixed synthetic archive into a separate Miniflare runtime and compares it with the source. It verifies a local recovery path, not a production backup pipeline.

## Reproduce

From the repository root, with the locked local dependencies installed:

```sh
node scripts/synthetic-restore-drill.mjs --help
node scripts/synthetic-restore-drill.mjs
node --test --test-concurrency=1 tests/synthetic-restore-drill.test.mjs
```

A successful drill exits 0, prints one JSON object to stdout and leaves stderr empty. It does not accept a state directory, archive path or cloud configuration. A failed assertion exits nonzero without printing a success report.

## What was restored

| Check | Observed local result |
| --- | --- |
| Source and destination isolation | Separate Miniflare D1/R2 instances in OS temp; destination fixture tables and object bucket start empty |
| Export and import | Version-1 JSON archive with SHA-256 verified before import; destination uses the archive, not the fixture seed |
| D1 data and relationships | One staff record, member, membership, cash drawer session and payment; imported as one D1 batch and compared with the source |
| R2 data and metadata | One synthetic PNG, with matching key, bytes, content type and `memberId` ownership metadata; the restored member points to that object |
| Cleanup | The command disposes of both runtimes and removes its own temporary workspace; it does not retain a backup file |

SHA-256 detects accidental alteration in the drill. It is not encryption or authenticated proof of provenance. The archive is plaintext synthetic data and is deliberately not suitable for real member records. D1 imports atomically within its batch; the drill does not imply cross-store atomicity with R2. The public tests exercise successful restore, argument rejection, and a synthetic payload altered without updating its digest. The corrupted archive is rejected with a nonzero exit and no success report.

## Still required before production

- **B43/B74, A39:** automated daily export and R2 copy, encrypted storage, a separate S3-compatible external copy, lifecycle/expiry evidence and an isolated restore from the actual external copy. Restore before launch and quarterly under the approved plan.
- **B73, A56:** approved privacy/retention rules, synthetic anonymization acceptance, and evidence that backup objects actually expire. This drill does not check legal compliance, the two-year anonymization rule or the 30-day production lifecycle.
- Agree on consistency across D1/R2, credential and encryption-key custody, access to the restore target, and incident handling before configuring any providers. No remote resources were contacted or changed.

See the [requirements](requirements.md), [U8 scope](delivery-plan.md) and [local drill evidence](../odd/tasks/synthetic-restore-drill.md).
