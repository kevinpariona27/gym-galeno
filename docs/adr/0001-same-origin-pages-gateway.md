# Route the public Pages API path to Workers

Use Pages for the browser app and forward `/api/v1` and its subpaths to the academic Worker through the `GYM_API` service binding. Pass the original Request and return the Worker response so the existing same-origin checks, session cookies, uploads and private responses stay intact. Keep static pages out of the Function routes and bind D1 and private R2 to the Worker. This supports the four services required by B78 while keeping the current Worker-hosted demo available during verification.

## Verification

The [local rehearsal](../academic-demo-rehearsal.md) exercised this path through Wrangler with synthetic data. The cloud project, private bucket and binding require separate release authorization and verification. See the [Pages service binding documentation](https://developers.cloudflare.com/pages/functions/bindings/#service-bindings).
