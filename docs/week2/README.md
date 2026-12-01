# Week 2 evidence: startup profiles and vouchers

This folder contains frontend verification against Student 1's **provisional API contract**, not a confirmed backend implementation. All screenshots were captured from the existing application by isolated Playwright contexts whose API requests were intercepted with contract fixtures. No live profile or voucher was created or changed. The Week 1 shell's connected badge in these captures also comes from the fixture health response.

## Completed module

- Startup profile creation, viewing, editing, cancellation, required-field validation, authenticated POST/GET/PATCH, loading and save states, errors/retry, and success notices.
- Voucher list GET, real response-based status counts, decimal amount display, `createdAt`/provided expiry dates, green/orange/blue status badges, rule messages, read-only details, and expiry updates while open.
- Four protected routes, role denial, refreshed-session user parsing, expiry notices and return routing, API 401/403 handling, and safe cancellation on navigation.
- Responsive layouts using the Week 1 components and typography with the provided Week 2 illustrations. The optional description is read-only until the centralized capability switch is enabled after backend confirmation.

## Screenshots

All files below are **contract-fixture test evidence**. Caption strips added to the supplied evidence identify that fact; they are not part of the application's UI.

| Page/state | Desktop | Tablet | Mobile |
| --- | --- | --- | --- |
| Create profile | [Desktop](screenshots/contract-fixtures/startup-profile-create-desktop.png) | [Tablet](screenshots/contract-fixtures/startup-profile-create-tablet.png) | [Mobile](screenshots/contract-fixtures/startup-profile-create-mobile.png) |
| View profile | [Desktop](screenshots/contract-fixtures/startup-profile-view-desktop.png) | [Tablet](screenshots/contract-fixtures/startup-profile-view-tablet.png) | [Mobile](screenshots/contract-fixtures/startup-profile-view-mobile.png) |
| Edit profile | [Desktop](screenshots/contract-fixtures/startup-profile-edit-desktop.png) | [Tablet](screenshots/contract-fixtures/startup-profile-edit-tablet.png) | [Mobile](screenshots/contract-fixtures/startup-profile-edit-mobile.png) |
| Vouchers | [Desktop](screenshots/contract-fixtures/vouchers-desktop.png) | [Tablet](screenshots/contract-fixtures/vouchers-tablet.png) | [Mobile](screenshots/contract-fixtures/vouchers-mobile.png) |
| Restricted role | [Desktop](screenshots/contract-fixtures/protected-route-access-restricted-desktop.png) | — | [Mobile](screenshots/contract-fixtures/protected-route-access-restricted-mobile.png) |

Additional evidence: [unauthenticated login redirect](screenshots/contract-fixtures/protected-route-login-redirect.png), [save error preserving fields](screenshots/contract-fixtures/startup-profile-save-error.png), [empty vouchers](screenshots/contract-fixtures/vouchers-empty.png), and [all voucher rules](screenshots/contract-fixtures/vouchers-all-business-rules.png).

## Verification

Lint, the production build, 22 Node unit checks, and 20 browser scenarios passed. Browser checks cover all four protected routes, actual bearer headers and request bodies, session restoration, creation and updates, response/error parsing, validation, cancelled requests, nullable dates, unknown statuses, live expiry changes, keyboard details controls, and responsive navigation at 320/390/768/1024/1366 pixels. Public Week 1 pages and existing placeholders passed smoke checks.

The [browser results](screenshots/contract-fixtures/browser-test-results.json) record every scenario. See [client README](../../client/README.md#validation-and-evidence) for repeatable commands and the provisional contract flags. The browser suite uses the existing development server and starts neither frontend nor backend.

## Demo guide

The [contract-fixture UI walkthrough](contract-fixture-ui-walkthrough.gif) is a slideshow of browser-test captures illustrating login, create/view/edit, vouchers, and protected access. It is not a recording of live backend mutations. The first browser scenario independently exercises login, profile POST, PATCH, refreshed GET, and success states with assertions on the requests and responses.

For a live backend demo after the team provides the endpoints:

1. Authenticate as a real `WOMEN_STARTUP_OWNER` using the existing Week 1 login.
2. Open `/startup/profile`; confirm that `data: null` opens the creation form (or configure the confirmed 404 behavior).
3. Save Business Name, Sector, and Region; verify the success message and returned values.
4. Refresh, choose Edit Profile, update values, and save; verify persistence on another refresh.
5. Open `/vouchers`; verify actual voucher amounts, statuses, provided dates, and rule messages. Repeat with no vouchers and committed/settled/expired vouchers if test allocations are available.
6. Log out and open each protected route; confirm the login redirect. Use a non-owner account to confirm restricted access.

## Submission status

Frontend source, reusable tests, screenshots, and documentation are ready for review. A Week 2 pull request has not been published. The live backend demo remains pending because the local backend currently has no Week 2 models/routes and was offline during testing. The current authentication setting and running frontend server were preserved.

Suggested PR title: **Week 2: beneficiary startup profiles and voucher dashboard**.

Suggested PR description:

> Startup owners can create, view, and update their required business information and view their vouchers through authenticated API services. Voucher status badges and rule messages distinguish available, committed, settled, and expired vouchers; private routes handle login, wrong roles, and expired sessions.
>
> Integration follows the documented provisional Student 1 contract with response parsing and field mapping centralized in services. Description writes remain disabled until confirmed. Lint, production build, 22 unit checks, and 20 isolated browser scenarios pass, including five responsive widths. Screenshots and the UI walkthrough use explicit contract fixtures; live backend verification is pending.
