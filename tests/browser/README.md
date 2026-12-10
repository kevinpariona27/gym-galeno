# Browser verification

From the repository root, install the locked dependencies and run the browser suite with a local Chrome or Chromium executable. The command builds the Worker before running the browser tests serially.

```sh
npm ci
CHROME_PATH=/path/to/google-chrome npm run test:browser
```

In PowerShell, set the path before running the suite.

```powershell
$env:CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
npm run test:browser
```

GitHub CI uses the Chrome executable on the Ubuntu runner. The regular `npm test` command runs without a browser.

The end-to-end scenarios build the web app in a temporary directory and use synthetic records in isolated local D1 and R2 stores. They cover role-specific workflows at mobile and desktop sizes, including member QR scanning with a simulated camera. The member PWA check uses Chrome's offline mode and verifies that the service worker serves the sign-in screen with sign-in disabled. When the web build contains `_headers`, the test server applies its static response policy and the suite checks the served headers.
