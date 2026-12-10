# Academic demo rehearsal

Show the price changing in Administration, D1 and the public home first. Then follow a synthetic member from registration to a completed workout. The [evidence](evidence/academic-rehearsal.json) comes from separate local browser and Pages/API rehearsals using simulated D1 and R2.

## Rehearse the price change

1. Run the existing local setup in the [README](../README.md) with a fresh synthetic store. Sign in as Admin. Open `/admin` and find **Precios de planes**.
2. Register two fictional members and sell a Monthly membership to the first at S/70. Save the Monthly base price as S/82.50. In the isolated D1 console, run the read-only query below. It should show `8250`.
3. Reload `/`. Verify Daily S/7, Traveler S/30, Monthly S/82.50, Quarterly S/222.75 and Annual S/792. Open the first member's balance, then sell to the second member. The two sales should show S/70 and S/82.50 respectively.
4. At the end of the rehearsal, restore Monthly to S/70 in Administration and reload the public catalog. Verify the original five prices and retain the sales as evidence in the rehearsal store.

```sql
SELECT base_price_centimos
FROM membership_catalog_prices
WHERE code = 'monthly';
```

## Rehearse the member workflow

1. Give the second fictional member their activation code. Activate the account, open the cash drawer, collect S/82.50 and upload a synthetic PNG or JPEG from Reception.
2. Open the member app on a phone and show the QR. From Reception, scan it, retrieve the private photo and confirm the identity. Present a fresh QR on the same day and check that the second entry is refused. The local integration rehearsal submits QR tokens through the API. A physical phone scan remains a separate check.
3. Assign a trainer and a one-day routine. In the member app, start the workout, record a set and finish it. At Reception, submit the counted cash and show the matching close. Use independent browser profiles for the two roles when presenting.

## Run Pages and Workers locally

Use two terminals and an isolated state directory. These commands do not require a Cloudflare deployment.

```sh
npm run build
npm run build --workspace @gym/web
npx wrangler d1 migrations apply gym-galeno-academic --config wrangler.academic-api.jsonc --local --persist-to .gym-local/academic-rehearsal
QR_KEY=$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))")
npx wrangler dev --config wrangler.academic-api.jsonc --local --persist-to .gym-local/academic-rehearsal --port 8812 --var QR_SIGNING_KEY_HEX:"$QR_KEY"
```

```sh
cd apps/web
npx wrangler pages dev dist-pwa --port 5212
```

Open `http://127.0.0.1:5212/`. This configuration uses the local Workers registry to connect Pages to the API. For the authenticated integration rehearsal, initialize a synthetic administrator in the isolated Wrangler D1 store with the existing password-hash format. The [browser walkthrough](../README.md#cómo-probarlo) uses the supported operator bootstrap on its separate local Miniflare store. For cloud release, administrator provisioning must follow the approved bootstrap procedure in the [deployment guide](cloudflare-demo.md#remote-gate).

## Release evidence

| Item | Status |
| --- | --- |
| Price editor and D1 row | Verified in local Chromium with synthetic sales. |
| Pages to Worker, cookies, origin checks, private photo, QR, workout and cash close | Verified locally. Remote topology and phone camera remain pending. |
| Reduced motion | Verified in mobile-sized Chromium with the reduced-motion preference. |
| Cloud access and budget | The existing hosted demo was reachable. A read-only inventory found no Gym Galeno Pages project or R2 bucket. The account could list an unrelated R2 bucket. The local fixture used a single 68-byte image, with one application upload and one authorized retrieval. Verify shared account usage, metadata operations and remaining R2 allowance before release. |
| Existing demo | [Gym Galeno Worker](https://gym-galeno-demo.kevin-pariona-27.workers.dev/). |
| Submission | [Academic report](integrative-project-draft.docx), [source repository](https://github.com/kevinpariona27/gym-galeno), [raw local evidence](evidence/academic-rehearsal.json). Verify the authorized submission revision before pushing. |
