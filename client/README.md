# Beneficiary Gateway (client)

React app for women startup owners (role `WOMEN_STARTUP_OWNER`).

## Run it
1. `cd client`
2. `npm install`
3. Copy `.env.example` to `.env` and set the values below.
4. `npm run dev`, then open http://localhost:5173

## Environment variables
| Name | Purpose |
|---|---|
| `VITE_API_BASE_URL` | Backend API base URL, for example `http://localhost:5000/api` |
| `VITE_USE_MOCK_AUTH` | `true` uses fake login and register in development only |

## Test user
No default user yet. With `VITE_USE_MOCK_AUTH=true` any valid email or phone and password logs in.

## Week 1 pages
`/`, `/login`, `/register`, `/not-found`, and protected placeholders: `/dashboard`, `/startup/profile`, `/vouchers`, `/products`, `/orders`, `/notifications`.

## Week 2: beneficiary profile and vouchers

`/startup/profile` now loads the startup owner's profile, shows the creation form when the API returns `data: null`, and supports viewing, editing, cancelling edits, and saving the three required business fields. It reuses the Week 1 form fields, authentication, layout, colors, Poppins typography, and artwork in `src/assets/`.

`/vouchers` loads the owner's voucher list and displays status counts, amounts, provided dates, status badges, read-only details, and business rules. Allocated vouchers are available only while unexpired; committed vouchers are locked, and settled vouchers are closed. Expiry updates while the page remains open. Unknown statuses remain visible and are unavailable for new orders.

Both modules include loading skeletons, empty/new-profile states, retryable errors, error/success toasts, and accessible validation. All four assignment routes (`/startup/profile`, `/vouchers`, `/orders`, `/dashboard`) require `WOMEN_STARTUP_OWNER`. A 401 clears the session and preserves the login notice and return destination; a 403 or wrong role shows the restricted page.

### Provisional API contract

These are Student 1's temporary integration assumptions, **not confirmed backend contracts**. No profile or voucher mock fallback is included in the application. The existing Axios client supplies the logged-in user's bearer token and the environment's API base URL.

| Request | Request/response assumptions |
| --- | --- |
| `GET /api/startup/profile` | `{ success: true, data: profile \| null }`; null opens the creation form. |
| `POST /api/startup/profile` | Sends trimmed `businessName`, `sector`, `region`; returns `{ success: true, data: profile }`. |
| `PATCH /api/startup/profile` | Sends the same three editable fields; returns the updated profile in `data`. |
| `GET /api/vouchers/me` | `{ success: true, data: voucher[] }`; an actual empty array shows the empty state. |

Profile response fields are `id`, `businessName`, `sector`, `region`, and optional `businessDescription`. Voucher response fields are `id`, `amount` (decimal string or number), `status`, `createdAt`, and optional/null `expiresAt`. The UI uses `createdAt` as the allocation/creation date. It invents neither currency nor expiry/allocation dates. `startupId` is not needed by this read-only UI and is never sent in profile requests.

Parsing, API types, payload filtering, and field mapping are centralized in `src/services/beneficiaryContract.js`; transport calls live in `startupProfileService.js` and `voucherService.js`. Change these adapters when the backend contract is confirmed. Malformed or unsuccessful responses produce an error instead of a false empty state or success message.

Two switches in `PROFILE_API_CONTRACT` default to false:

- `descriptionWritable`: The optional description is displayed, including any description returned by the API, but its editing control is disabled and `businessDescription` is excluded from POST/PATCH until backend support is confirmed. Enabling the switch activates editing and the design's 500-character limit.
- `missingProfileIs404`: Enable only when the backend confirms that 404 means this user has no profile. By default, 404 is an error so a missing route cannot be mistaken for an empty profile.

### Validation and evidence

From `client/`:

```powershell
npm run lint
npm run build
npm run test:week2
```

Browser checks use an **already running** frontend and an installed Playwright runtime:

```powershell
$env:NIB_PLAYWRIGHT_MODULE = '<absolute path to installed playwright module>'
$env:NIB_BROWSER_EXECUTABLE = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
# Optional: set NIB_UI_BASE_URL if the existing frontend uses another URL.
npm run test:week2:browser
```

The browser executable override can be omitted when Playwright's Chromium is already installed. The browser suite starts no application server and intercepts every API request in isolated browser contexts using labelled contract fixtures. It exercises real auth/API parsing even if the existing Week 1 mock-auth setting is enabled; it does not change that setting or any running server.

Verified on 14 November 2026: lint, production build, **22 unit checks**, and **20 browser scenarios** passed. The browser scenarios include create/edit/reload, failed-save preservation, cancellation, API errors/retry, malformed responses, exact request bodies/bearer headers, all voucher business rules, expiry while open, cancelled requests, 401/403 handling, four private routes, and Week 1 smoke checks. All Week 2 layouts were checked at **320, 390, 768, 1024, and 1366 pixels** for overflow and usable controls.

See [the Week 2 evidence and demo guide](../docs/week2/README.md) for desktop/tablet/mobile screenshots and a UI walkthrough. These screenshots and the walkthrough use provisional contract fixtures; they are not evidence of a live backend connection.

### Remaining integration work

The current local backend has no startup-profile/voucher models or routes and was offline during verification. A live backend demo remains pending implementation and confirmation of those endpoints. Use a real startup-owner token for that demo; the existing Week 1 mock-auth setting is unchanged, and its mock token cannot authenticate with a real backend.

Week 2 remains a voucher viewing interface; order creation belongs to a later assignment. The existing Week 1 dashboard and other placeholders are preserved. The frontend development server was not started or restarted during this work.

### Local Week 2 demo preview

In the development app, log in through the existing startup-owner login, open `/startup/profile` or `/vouchers`, and choose **Try demo data**. A visible **Demo preview** notice identifies sample data. Create a startup profile, edit it, cancel edits, save changes, and view allocated, committed, settled, and expired sample vouchers. **Reset demo** returns to the creation form; **Use connected data** restores the existing API services. Production builds always use connected services and hide the preview controls.

The preview is explicitly selected and never used as an automatic fallback for failed API requests. It makes no profile/voucher HTTP requests, changes no real profile or voucher, and introduces no endpoints or backend response schemas. Authentication and startup-owner route protection still apply. The live services and provisional contract remain unchanged.

`beneficiaryDemoService.js` returns only the existing frontend view models. Each owner's sample profile and four vouchers are isolated under that owner's ID, kept in session storage until reset or the tab closes, and retained in memory if browser storage is blocked. Supplied voucher amounts and dates are sample values; no currency is assumed. Optional description writes remain disabled pending backend confirmation.

`BeneficiaryDataContext.jsx` supplies either the connected services or the demo service to these two pages. Changing the mode or resetting the preview remounts their resource/form state and cancels pending work. No environment changes or server restart are needed.

After the team merges, confirm the existing profile/voucher contracts in `beneficiaryContract.js`, connect the protected API services to the actual backend, and verify persistence and owner-scoped voucher responses using a real startup-owner token. Backend code, product/order pages, and other roles are outside this Week 2 change.

Focused verification on 15 November 2026: lint, production build, **30 unit checks**, and the demo browser checks passed. The browser checks exercise login, required-field validation, create/edit/cancel/reload, all voucher business rules, reset, switching back to the connected API services with bearer headers, owner isolation, and the four protected routes. Profile viewing/editing and voucher cards were checked at **320, 390, 768, 1024, and 1366 pixels** for overflow and usable controls.

Run `npm run test:week2` for unit checks and `npm run test:week2:demo:browser` with the installed Playwright/browser settings above for the focused browser checks. Neither browser script starts or restarts application servers.

The following screenshots show the explicitly labelled local demo. Authentication and connected-service checks use isolated browser fixtures; these captures do not demonstrate live backend profile/voucher records.

| Demo screen | Desktop | Tablet | Mobile |
| --- | --- | --- | --- |
| Create profile | [Desktop](../docs/week2/screenshots/demo-preview/profile-create-1366.png) | — | — |
| View profile | [Desktop](../docs/week2/screenshots/demo-preview/profile-view-1366.png) | [Tablet](../docs/week2/screenshots/demo-preview/profile-view-768.png) | [Mobile](../docs/week2/screenshots/demo-preview/profile-view-390.png) |
| Edit profile | [Desktop](../docs/week2/screenshots/demo-preview/profile-edit-1366.png) | [Tablet](../docs/week2/screenshots/demo-preview/profile-edit-768.png) | [Mobile](../docs/week2/screenshots/demo-preview/profile-edit-390.png) |
| Vouchers | [Desktop](../docs/week2/screenshots/demo-preview/vouchers-1366.png) | [Tablet](../docs/week2/screenshots/demo-preview/vouchers-768.png) | [Mobile](../docs/week2/screenshots/demo-preview/vouchers-390.png) |

The [focused browser results](../docs/week2/screenshots/demo-preview/verification.json) list the verified workflows. All changes remain local on the existing branch.

## Week 5: beneficiary dashboard, low bandwidth, and PWA

`/dashboard` aggregates voucher values through the existing `GET /api/vouchers/me` service and order counts/financial impact from `GET /api/orders`. Voucher categories use `ALLOCATED`, `COMMITTED_TO_ORDER`, and `REDEEMED_AND_SETTLED`; available value excludes expired allocated vouchers. Order counts use the existing order statuses, supplier discounts use `discountMinor`, and cleared purchase value uses `netMinor` for `VERIFIED_AND_CLEARED` orders. Pending OTP orders link directly to their order detail page. Dashboard requests show skeletons, retryable errors, and a clear offline state. Recent orders are capped at five; `/orders` renders ten rows per page and waits briefly before applying search.

In development, **Preview sample dashboard** explicitly selects local sample vouchers and orders; the banner identifies the metrics as sample data. It is never an automatic fallback for failed connected requests. Production uses the API services and bearer authentication. Confirm that the order endpoint returns an array or `{ success: true, data: [...] }` and the established order view-model fields (`id`, `status`, `createdAt`, `grossMinor`, `discountMinor`, `netMinor`, `currency`, `items`) before backend merge; no dedicated dashboard endpoint is assumed.

The app includes `public/manifest.json`, 192px and 512px NIB icon assets, a root-scoped `public/service-worker.js`, and `/offline`. The worker precaches the production HTML shell, bundled JS/CSS, manifest, NIB logo icons, and offline page; it does not cache API responses. On a network failure, navigation falls back to the offline page. For a local installability/offline check, run `npm run build` then serve the build with `npm run preview` on localhost, visit once while online to install the worker, and reload with the browser network disabled. The development server does not register the worker.

Low-bandwidth details include skeleton loading, existing lazy-loaded product imagery, compact dashboard cards, recent-order limits, client-side order pagination, and debounced order search. The optional USSD simulation was not implemented; it is outside the required dashboard/PWA scope and no simulation endpoint contract was supplied.

## Week 6: final beneficiary hardening

All authenticated API 401 responses now clear the access token, reset the beneficiary session, and redirect through the protected-route guard to Login with the requested path preserved. The login page shows the required session-expired message. Order detail offers OTP confirmation only for `DELIVERED_PENDING_HANDSHAKE`, displays a receipt after confirmed success, and the development demo exercises invalid, expired, correct, and replayed OTP behavior. Notifications have a read/unread page backed by the assignment's GET/PATCH routes. These demo actions remain local sample data and do not claim a real settlement.

Run `npm run test:week2` and `npm run test:week3` for focused unit coverage, then `npm run lint` and `npm run build`. `npm run test:week6:browser` runs the OTP/receipt/notification/dashboard browser flow and writes screenshots under `docs/week6/screenshots`; it requires the already-running Vite app and Playwright module described by the Week 2 browser instructions. The hand test matrix is in [`docs/student1-test-cases.md`](../docs/student1-test-cases.md) and the timed presentation is in [`docs/student1-demo-script.md`](../docs/student1-demo-script.md).

The checked-in backend currently implements auth and user lookup only. Live beneficiary profile, voucher, product, order placement, OTP, and notification APIs, a production backend URL, and hosting credentials are not available here. `vercel.json` configures SPA route fallback, but live deployment and live end-to-end verification remain pending those dependencies. No demo credentials are committed.
