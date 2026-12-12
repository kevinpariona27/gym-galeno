# Catalog price audit: contract draft for issue #48

This draft covers recording catalog price changes. The application does not yet write these events. It adds no audit reader, endpoint, migration, permission, or retention policy.

## Proposed addition to `changeCatalogPrice`

Keep the existing [PATCH contract](../api/memberships.openapi.yaml), including its Admin-only authorization, request, status codes and catalog response. See B70 and A54 in the [requirements](../requirements.md) and the catalog-price and audit-history rows in the [permission matrix](../permissions.md).

When a validated request changes a base plan's price, persist one audit event with the base plan code, previous and new prices in integer céntimos, the authenticated Admin's staff ID, and the server timestamp of the change. Record only effective changes: a request that leaves the price unchanged returns the existing catalog response without a new event. Rejected requests leave both the catalog and the audit history unchanged.

The price and event must commit together. The previous price is the one immediately before the successful change, not a value read outside the write transaction. A failed audit write must not leave a changed price. Quarterly and Annual remain derived from Monthly; record only the base-price change. Previously sold memberships retain their recorded amounts.

## Proposed synthetic acceptance — not executed

| Case | Expected result |
| --- | --- |
| Authorized effective change | With Daily at 700, a credential-ready Admin sets it to 701. The existing response shows 701; one event records `daily`, 700 → 701, the Admin's staff ID, and the fixed test clock. An existing sale keeps its original amount. |
| No effective change | The same Admin submits 701 again. The catalog response is unchanged and no second event is recorded. |
| Rejected request | A Reception session submits a valid different price and gets `403`; an Admin submits an invalid price and gets `400`. Neither request changes the price or adds an event. |
| Atomicity | If event persistence fails, the original price and history remain unchanged. |

The existing HTTP operation can verify response, authorization and catalog behavior, but it does not expose events. Before implementing this draft, settle a supported observation path for synthetic persistence and atomicity checks. Do not infer audit persistence from a successful PATCH. The broader Admin audit view and its retention and date range remain out of scope.
