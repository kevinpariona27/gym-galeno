# Issue 52 — local keyboard journeys

The keyboard test covers staff recovery with a real one-time token, cash opening, a full cash payment and blind cash close as Reception, and a member saving a set and finishing a workout.

The test reproduced two defects in `/clave`. The skip link triggered a reload that discarded the token, and submitting a new password left focus on the document body. The recovery screen now reloads for recovery-token fragments and moves focus to “Ya puedes entrar” after saving. Tab from that heading reaches “Iniciar sesión”.

## Journeys verified

| State | Keys and results |
| --- | --- |
| Recovery and staff sign-in, 1280 × 800 | Open the synthetic `/clave` link. Tab to “Saltar al contenido” and press Enter. Focus lands on main, and the first Tab reaches “Contraseña nueva”. Enter a password and an incomplete match in “Repite la contraseña”. The confirmation field reports the mismatch and clears it once the text matches. Tab to “Guardar contraseña” and press Enter. Focus lands on the success heading. Tab to “Iniciar sesión” and press Enter, then sign in with the new password using Tab and Enter. The session identifies the account as `Reception`, and its landing page focuses “DNI del socio”. |
| Reception member lookup and cash close, 1280 × 800 | Enter the synthetic DNI. Tab to “Buscar socio” and press Enter to load the named member. Tab to “Caja del día: abrir o cerrar” and expand it with Enter. Enter S/ 12 and activate “Cerrar caja” with Tab and Enter. Focus begins on “Cancelar”. Tab to “Confirmar conteo” and Tab again to wrap to “Cancelar”. The expected amount stays hidden. Escape closes the dialog and restores focus to “Cerrar caja”. Shift+Tab returns to the amount. Press End and append a zero, then reopen the dialog and activate “Confirmar conteo” with Tab and Enter. The same session closes at S/ 120 with zero difference, demonstrating that Escape did not save the S/ 12 count. |
| Authenticated member workout, 390 × 844 | Skip to main and sign in by DNI with Tab and Enter. Wait for the seeded routine, then activate “Empezar o continuar entrenamiento” with Enter. Focus moves to the workout heading. Tab through “Volver a cargar” to “Agregar serie a Sentadilla” and press Enter. Tab reaches the new row’s remove button, weight field and repetitions field in order. Enter 22.5 kg and 10 repetitions, then Tab to “Guardar series” and press Enter. After the save confirmation, one Tab reaches “Terminar entrenamiento”; Enter completes the workout. The two values remain visible and the finish button is no longer present. |

## Cash opening and payment evidence

Reception opened the cash session with S/ 50 using Tab and Enter. After the member lookup, Tab reached “Monto en soles”; the journey replaced the prefilled amount with `70` and submitted “Cobrar S/ 70.00” using Tab and Enter. The browser showed the cash confirmation and the updated no-debt message. The Admin payment list returned exactly one unreversed cash record for 7000 céntimos, recorded by Reception. The blind close then showed S/ 120 expected and zero difference. The full Chrome suite passed 16/16.

## Reproduce

Run with local Chrome or Chromium and the locked dependencies installed. Set `CHROME_PATH` to the browser executable; on this Windows checkout it is `C:/Program Files/Google/Chrome/Application/chrome.exe`.

```sh
npm run test:browser
```

The [browser test](../../tests/browser/issue-52-keyboard-journeys.test.mjs) uses a production-mode web build and disposable local Miniflare D1/R2 stores. The local API provisions synthetic accounts and records. The earlier Chrome 158 run on Windows supplied browser key events and text insertion into the focused field. The test opens and submits controls by keyboard and reads DOM state to check focus and outcomes.

## Remaining coverage

The browser suite also exercises a previously consumed staff recovery link in a fresh browser. It checks fragment removal, keyboard submission and the refusal message without printing the token.

Staff token issuance in the Admin UI, expired tokens, and token handoff by QR remain outside this run. The payment journey does not cover partial payments, digital methods or payment failures. Reception discrepancy justification and camera interaction remain unverified by keyboard here. Workout history and additional browser and assistive-technology combinations remain to be exercised. The [earlier Lighthouse and keyboard evidence](issue-52-lighthouse.md) covers a separate run.
