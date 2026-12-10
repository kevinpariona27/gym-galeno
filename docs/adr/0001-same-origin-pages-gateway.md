# Route the public Pages API path to Workers

Use Pages for the browser app and forward `/api/v1` and its subpaths to the academic Worker through the `GYM_API` service binding. Pass the original Request and return the Worker response so the existing same-origin checks, session cookies, uploads and private responses stay intact. Keep static pages out of the Function routes and bind D1 and private R2 to the Worker. This supports the four services required by B78 while keeping the current Worker-hosted demo available during verification.

## Response security policy

Roadmap item 6.1 adds an enforced content security policy, one year of host-only HSTS, frame denial, MIME sniffing protection, referrer protection and browser feature restrictions. Pages and Worker static assets use `_headers`. The app loads resources from its own origin, allows same-origin camera use for Reception, and displays private check-in photos through local blob URLs. Staff dialogs use inline stylesheet elements for their scroll lock. The policy blocks inline scripts and inline style attributes. The Worker and the gateway's service-failure response apply the API policy, which denies document resource loading and retains `Cache-Control: no-store`.

The public catalog follows B81 and A60. Member QR issuance and Reception photo retrieval follow B39, B46 and A44, and photo upload follows B94 and A77. The service worker follows B71 and A55 by caching static assets only. See the [permission matrix](../permissions.md), [catalog contract](../api/memberships.openapi.yaml), [check-in contract](../api/entry-attendance.openapi.yaml), [upload contract](../api/front-desk.openapi.yaml) and [workouts and PWA contract](../api/workout-sessions.openapi.yaml).

## Verification

The [local rehearsal](../academic-demo-rehearsal.md) exercised this path through Wrangler with synthetic data. The cloud project, private bucket and binding require separate release authorization and verification. See the [Pages service binding documentation](https://developers.cloudflare.com/pages/functions/bindings/#service-bindings).
