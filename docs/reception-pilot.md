# Reception pilot checklist

Start with a supervised synthetic shift. Use this checklist to decide when a small reception pilot is ready for real members.

## Run a synthetic shift

1. Sign in on the reception device. Open cash and register a fictional member. Sell a plan and record a synthetic payment. Check that the balance matches the receipt.
2. Scan the member app's QR on the actual reception and member devices. Compare the private photo and confirm entry. Attempt a second entry. Rehearse the fallback with the original DNI when QR or the photo is unavailable. Keep checks online and follow the existing verification flow. [Entry contract](api/entry-attendance.openapi.yaml)
3. Close cash using the counted amount. Compare the close with the rehearsal payments and log any variance or incident. [Cash contract](api/payments-cash.openapi.yaml)

## Release gates for real data

| Owner to confirm | Evidence to collect |
| --- | --- |
| Gym owner and legal reviewer | Approved privacy notice, version and retention decisions, with a clear treatment for entry photos. Confirm the implementation captures the approved consent version and timestamp. |
| Application maintainer | Test access by role and verify the deployed private bucket and keys. Repeat the B72 server-side p95 measurement with a synthetic 500-member workload and five simultaneous staff lanes in the authorized release environment. Record workload, timing boundaries and outcomes. |
| Operations owner | Show the automatic daily backup, 30-day retention and an isolated restoration from the external copy with synthetic data. Compare rows, relationships, images and metadata. |
| Reception lead | Record the operator, approved group size and review date before enrolling members. Walk through the camera, DNI fallback and cash reconciliation on the actual equipment. |

Request explicit authorization for the first use of real data. Widen the pilot only after reception completes an agreed shift, reconciles the cash and reviews outstanding incidents. Record that decision and the evidence used.

[Privacy readiness](privacy-readiness.md) · [Local restoration evidence](synthetic-restore-drill.md) · [Local benchmark evidence](synthetic-checkin-benchmark.md)
