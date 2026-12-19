# Studio Phase 6 development checkpoint

Local changes on the existing dirty master checkout at 9b0fd0ea. No release, push, live gateway change, production migration or pricing write. Both previous backup directories and the journey directory existed at inspection. The read-only business settings and material rates matched the handoff.

## Ownership audit

Shop creates guest shelf orders with a browser-provided session UUID, contact snapshot, consent and per-order token hashes. Its checkout token is derived from the checkout key and session. Its tracking endpoint verifies an order-specific token. The session UUID alone cannot authorize a private model. Claiming now requires the current Supabase email confirmation and a matching normalized checkout email. A stale candidate ID alone cannot claim an order. Existing Shop claims clear guest tokens and update the ledger.

The restored schema requires user_id on orders, quote_versions, quote_captures and model_files. It allows null on cart_items.user_id, shelf_orders.user_id and payment_attempts.customer_id. Studio pricing commits use a UUID owner. Checkout, finalize-cart, locked storage paths and recovery all assume a registered owner. The local cart merge copies client payloads and cannot establish storage rights.

Supabase anonymous users would share the authenticated role across Classic, Shop and account policies. Dedicated nullable owner columns would affect every order reader and writer. Selected a separate server-managed identity for the relay, with service-only, RLS-enabled session rows. Keep guest order ownership separate from short-lived sessions. Next step is a transactional guest cart and order mapping with permanent paid-file references and a verified claim operation. Do not cascade paid records on session deletion. Do not pass a guest relay identifier into registered checkout.

## Implemented locally

- Guest slicing is opt-in via FLUX_STUDIO_GUEST_SLICING=1 and existing Studio gates. Disabled by default. The separate pricing flag still gates v2. Guest pricing preview only. Guest cart commits are rejected.
- The first staged upload issues a host-only HttpOnly cookie with a random 256-bit value. The database holds its SHA-256 digest and an opaque owner UUID. Expiry is fixed at 24 hours. The existing cleanup cron deletes expired sessions when enabled. Relay cleanup remains separate.
- Guest requests use encrypted staged uploads even for small plates. The service RPC locks the session, allows ten reservations per rolling hour, one active job and a 15-minute upload reservation. A completed result frees the slot on polling or the next upload. Socket or storage failure after reservation can still strand a job until expiry. Cookie replacement creates a fresh quota. Existing IP limits and global queue checks remain necessary.
- Shop reservation cleanup had an ambiguous order_id output variable. A separate migration qualifies the table column. Review before deploying as it restores execution of existing cancellation logic.
- Worker feasibility entry point is convert_model.prepare(bytes). Install requirements-conversion.txt in an isolated Python 3.12 environment. It uses the existing Ubuntu sandbox, a temporary directory, stripped environment, CPU, memory, output and wall limits. Only accept successful subprocess results. No upload endpoint calls the converter yet.

## Format boundaries

STL and OBJ use millimetres by convention. Confirm units in the UI before enabling import. OBJ supports triangles and simple quads, ignores materials and never fetches references. 3MF supports one core model with build items, components, transforms and units. It rejects external model references, required extensions, DTDs, unsafe paths, cycles and oversized archives. Only the geometry document is read. Project settings, supplied G-code, colours and AMS are excluded. Multi-document Bambu projects are unsupported. STEP and IGES use OpenCascade and output a flattened binary STL. Complex assemblies, partial transfers, curved surface accuracy, manifold checks and adversarial load need further validation. Never advertise these formats in Studio until preview, source manifest, private original retention, conversion and admin downloads are connected.

## Evidence

- PASS on fresh network-isolated Supabase Postgres and a second isolated local Supabase with the previous journey schema. Session SQL assertions cover role privileges, expiry, replay, quota and independent owners. Eight simultaneous REST reservations on one session yielded one success and seven denials. Anonymous read and RPC returned 42501.
- PASS on isolated database rerun after qualifying the reservation query. 23 passed and 4 pre-skipped RLS cases remain unverified. No real payment was attempted.
- PASS on three mesh tests including binary and ASCII STL, OBJ, an inch-based two-part 3MF with 50.8 mm offset, and malformed input rejection. STEP and IGES box tests preserved source SHA-256 and 11 × 22 × 33 mm bounds. Actual A1 Bambu Studio slicing of each conversion gave 3.71 g and 1569 seconds at 0.20 mm PLA, two walls, 15% infill, support and brim off.
- FAIL on initial broad Vitest discovery. It included Playwright specs and a node:test file, lacked a listening local database and failed five WhatsApp conversation-memory assertions. Worker tests were run separately. No messaging changes.
- UNVERIFIED end-to-end guest access, storage ACLs, 50 MiB transfers, account merging, checkout, coupons, payment retries, webhook interruption, tracking, invoices, admin fulfilment, physical devices, mobile browsers, production build and launch readiness. Configurable limits and registered concurrent-job enforcement remain open.
- PASS on 177 targeted Vitest cases, five Node relay cases, TypeScript, targeted ESLint and git diff --check. Rebuilt Quote-Studio.html from source. Isolated database containers stopped after testing.

## 19 December continuation

This checkpoint supersedes the feasibility-only status above. The public site, production database, gateway mode, pricing settings and deployment flags were left untouched.

### Local implementation

- The Studio picker, encrypted staged upload, relay, Python conversion subprocess, signed encrypted preview and original manifest are connected. Run the worker with FLUX_CONVERSION_PYTHON pointing at an absolute Python path with requirements-conversion.txt installed. FLUX_STUDIO_FORMATS=1 controls discovery and submission. Deploy the converter-capable worker before enabling this flag in a test environment. Existing STL preview remains local.
- Guest slots now count conversions separately. Ten conversions per session per hour is a provisional development setting. Ten slices per hour remain available. Both share the single active slot. Registered upload finalization no longer counts twice toward the request limit.
- The additional FLUX_STUDIO_GUEST_CART=1 flag enables server-owned guest plates with the existing guest and pricing flags. Cart records expire no later than their session. Quantity changes recalculate from the private approved snapshot. The cart uses current bulk, delivery and tax rules for an estimate. Classic cart remains accessible separately.
- After sign-in the customer explicitly adds the guest plates to the account. A server action copies locked objects and calls a transactional RPC. The session is bound to one destination before transfer. Original uploads and the production plate retain their digests. The internal original object key still ends in .stl for compatibility with retention rules. Admin downloads use the original display filename. No separate permanent per-part converted file is provided yet.
- Guest Buy Now is hidden and guest payment remains unavailable. The account flow retains its existing payments guard. No checkout release is authorized.

### Local results

| Check                         | Result                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Simultaneous SQL reservations | PASS, 8 of 8 independent sessions and 1 of 8 for one session. These are queue reservations. Bambu runs serially.                                                                                                                                                                                                                                                                                    |
| Local Supabase                | PASS, session, guest cart and merge migrations and SQL assertions on the restored local stack. A separate bare Postgres fixture lacked some auth functions, so its schema restore was insufficient for integration checks.                                                                                                                                                                          |
| Local Supabase Storage        | PASS, two runs of a 52,428,800-byte padded OBJ through signed PUT, decryption, conversion and encrypted preview. Anonymous download denied. Copied source digest matched. No test objects left. Small tetrahedron with comment padding, not a dense mesh. Local private bucket with Studio write restrictions, not the full production policy set.                                                  |
| Relay                         | PASS, six Node tests including eight owner-bound encrypted previews, wrong-owner rejection and cleanup in a storage fixture.                                                                                                                                                                                                                                                                        |
| Chromium                      | PASS, generated Studio HTML with intercepted HTTP and in-memory storage, real conversion and Bambu Studio. OBJ 20 × 20 × 20 mm, 1.09 g, 970 s. STP and IGS 11 × 22 × 33 mm each, 3.71 g, 1569 s. Two-part 3MF 50 × 20 × 20 mm, 2.11 g, 1080 s. First OBJ test waited for a price in the weight field. Corrected selector and reran successfully. These were basic estimates with fixture materials. |
| Mobile-size preview           | PASS, WebKit STP and Chromium 3MF at 390 × 844. WebKit needed the existing local library wrapper. Physical devices unverified.                                                                                                                                                                                                                                                                      |
| Targeted regression           | PASS, 184 Vitest cases across 22 files including guest pricing commit and quantity changes. Earlier broad-suite failures remain separate.                                                                                                                                                                                                                                                           |

### Remaining scope

Run the complete browser journey through the actual Next routes and Supabase including guest refresh, mixed carts, login transfer, expiry, multi-plate retries and concurrent users. Test dense meshes and complex assemblies. Address limits, queue recovery, orphan cleanup after transfer failures and full policy parity. Complete guest payment, coupons, webhook reconciliation, durable order and file ownership, invoice and tracking tokens, admin controls, full regression and build before any launch decision.

Final static checks passed for TypeScript, targeted ESLint and git diff --check.

## 19 December 2026 · Guest checkout and fulfilment update

This checkpoint supersedes the earlier pending payment and tracking notes. Work remains local. Apply the guest checkout, retention and controls migrations in timestamp order before deploying the application. The Studio pricing and guest feature gates remain separate. Set a dedicated, stable 32-byte hex FLUX_STUDIO_TRACKING_KEY before issuing links. The fallback uses the relay key, so rotating that key would invalidate existing links.

- Guest checkout uses server cart records, current pricing and a consented contact snapshot. A private purchase ledger reserves the selected plates and binds the payment attempt. A missing production file blocks payment initiation. Account-specific and usage-limited coupons require sign-in.
- The callback and webhook share payment verification and atomic order creation. Paid orders survive guest session deletion. Only a verified account with a matching email and valid tracking proof can claim an order. Claiming revokes the link.
- The confirmation page takes the proof from the URL fragment and passes it in a request header. It supports invoice download, print and secure link copying. Admin access covers original files and production plates. The guest controls page manages slicing, checkout, tracking, file size, hourly quotas, session duration and optional formats.
- No production migration, public release, rate change or live payment was performed.

### Verification in isolation

PASS for five SQL scripts on local Supabase including multi-plate fulfilment, replay, invalid payment data, verified claim, revoked tracking and role checks. A rolled-back test aged two paid objects by three days. Neither was selected for cleanup.

PASS for 193 targeted Vitest cases, six relay tests, three mesh and one CAD worker tests. TypeScript, targeted lint and whitespace checks passed. The wider suite previously had WhatsApp failures and has no clean full-suite result here.

PASS for two Razorpay Test Mode payments of ₹111.61 each using Chromium and the demo bank. The harness combined real provider verification, local Supabase and application actions with mocked session, settings, rate limiting and admin authorization. Two orders had distinct invoice numbers. The second payment used stored STEP and STL files verified byte-for-byte through signed downloads. A locally signed webhook completed the purchase after browser closure before callback processing. Duplicate delivery, bad signature, wrong session and cross-order invoice checks passed. External webhook delivery remains unverified.

### Outstanding before release

Verify the full browser journey from fresh upload through payment including login transfer, failed payment retries and parallel customers. Test physical devices and complex assemblies. Finish configurable concurrent jobs, reconcile abandoned pending purchases before deleting their objects, align cleanup with shorter session lifetimes and retain separate converted files per part. Pending purchase files are currently protected from cleanup. Recheck the full regression suite and rotate previously shared credentials before any release.

### Production build and mobile confirmation

PASS for the standard npm run build (Turbopack) with local Supabase in an isolated project copy including the root types directory. An optional webpack run hit the default Node heap limit. A retry reported a CSS module warning in InstagramAd.module.css and was stopped. No Instagram files were changed.

PASS in fresh 390 × 844 Chromium and WebKit contexts against the production build via local HTTPS. Both displayed confirmation from an order link and generated a nonempty invoice Blob with a PDF header without horizontal overflow. A modified proof and a different purchase's invoice returned HTTP 404. The initial HTTP-only WebKit harness blocked HTTPS-upgraded local scripts. Using a loopback TLS proxy resolved that without changing site security. These tests did not verify saving the file to a physical device.

The earlier unfiltered Vitest run recorded 782 passed, 5 failed and 27 skipped with 14 failed suites including Playwright and integration collection errors. The targeted results above do not supersede those failures.

## Phase 6G · Queue admission and mobile guest journey

Apply 20261219010300 and 20261219010400 together after draining previous relay jobs and outstanding upload tickets. The new API requires both migrations even for registered users. No production changes were applied. Admin can set simultaneous jobs separately for guests (default 1, range 1–4) and accounts (default 2, range 1–8). Conversion and slicing share active slots. The queue allows up to 24 reservations including unfinished uploads. This controls admission. The existing Bambu worker still pulls one job at a time.

The server checks a private slot per ticket. Staged uploads expire after 15 minutes if never submitted. Successful submit consumes a reservation exactly once. Results release slots on poll. Later requests also reconcile missing polls, including other owners when at capacity. If the publisher fails, missing inputs without results have a five-minute grace period. The existing guest transfer check uses the latest active deadline. Direct registered STL uploads also reserve a slot.

### Local evidence

- PASS for six transactional SQL files, including account and guest limits, expired reservations, replay, role grants, transfer protection and queue saturation with recovery after release.
- PASS for synchronized SQL admissions. Eight independent guests got eight reservations. Eight same-guest attempts got one reservation. Eight requests for one registered owner got two. These counts measure admission, not simultaneous Bambu processes.
- PASS for real Next.js route calls with local Supabase. Encrypted STEP upload matched the original bytes after decryption. Two simultaneous finish calls returned 202 and 429. Unauthenticated status returned 401. Conversion was ready and the next request succeeded.
- PASS for the standard production build, 193 targeted Vitest cases, six relay tests and targeted ESLint. Browserslist reported stale data.
- PASS in a fresh 390 × 844 Chromium context. STEP upload, isolated conversion, preview, Bambu A1 slicing (3.71 g, 1569 seconds), server pricing, saving originals, guest cart reload, delivery and consent form, and server total review all succeeded in one run. The test closed the slicing report and selected essential cookies. It stopped before starting a new payment. The loopback HTTPS harness mapped signed storage URLs to the local Supabase service and forwarded the local origin. A disposable PLA material fixture was used. This does not verify hosted CORS or production rates.
- PASS for the same fresh STEP-to-review journey in WebKit at 390 × 844. An initial Playwright request interception forwarded an empty original and the server correctly refused the save. Streaming storage requests through the loopback HTTPS proxy preserved the file. The retry completed pricing, original verification, cart reload and guest total review. No payment was initiated during these two mobile journeys.
- UNVERIFIED for real-device behaviour, concurrent physical slicing throughput, one continuous mobile journey through the external gateway and webhook, and the remaining launch checks above. The earlier broad regression failures have not been resolved.

## 19 December · Pre-deployment verification

All tests below used local infrastructure and Test Mode. No production migration, credential change, Git push or deployment was made. Read-only inspection of the configured material and business settings matched the five supplied rates, overhead, margin, tax, delivery and both discount tiers. The checkout fixtures used disposable local rates.

### Changes since the queue checkpoint

- New converted imports keep the authenticated worker STL separately for each uploaded file. The cart stores its SHA-256 alongside the original metadata. A multi-part file stays together. The final oriented plate is a third object. Previously purchased orders without this metadata still expose their existing files.
- Admin downloads require an authorized order and a valid file index. Account transfer copies the converted file as well as the original and the plate. The converted object uses the same private storage and payment retention rules.
- Migrations 20261219010500 and 20261219010600 extend cleanup to converted objects and expire unpaid locked files at the guest deadline. Expired guest session markers remain while unpaid objects await deletion. Run the updated cleanup cron only after these migrations. Encrypted relay cache expiry remains 24 hours.
- A resumed payment checks the gateway order history after proving guest ownership. A single capture is reverified through the existing payment path. Unsettled or ambiguous payment histories block a second attempt. Empty or entirely failed histories may retry. Payment modes must match.
- The WhatsApp test now scopes its simulated RPC failure to one call. Shop RLS tests use real seeded inventory, isolated customer clients and the local anonymous key. Test cleanup refuses non-loopback databases.

### Results

- PASS for fresh Chromium STEP import through real Bambu A1 slicing, cart reload, order review, Razorpay Test Mode, confirmation and invoice PDF. The checkout frame used desktop width for bank selection. A separate test resumed an interrupted purchase and reached confirmation and invoice.
- PASS for a signed-in owner adding a guest project, then reloading the registered cart. Database checks found one cart row, converted metadata and a separate private STL. The harness routed local Supabase Auth and REST through loopback HTTPS.
- PASS for a fresh paid guest purchase with an actual local Admin login. Original STEP, converted STL and plate downloaded via separate signed redirects and matched the recorded SHA-256 values. Guest access returned 401 and an invalid converted-file index returned 404. The Admin order page displayed the converted link.
- PASS for a rollback test ageing all three paid objects by three days and expiring the session. None became eligible for deletion. A real temporary unpaid converted object was selected on early expiry. The cleanup RPC kept the marker while the object existed and removed it after storage deletion.
- PASS for exact 50 MiB encrypted OBJ upload and conversion via Next and local Supabase, including byte comparison, one accepted submit and one rejected duplicate. The fixture contained a 300 × 300 grid of quads (180,000 triangles) and comment padding. This does not demonstrate a 50 MiB mesh at maximum triangle density.
- PASS for two CAD tests covering a single solid and a 12-part, offset assembly exported separately to STEP and IGES. Both assembly conversions preserved the expected 194 × 57 × 35 mm overall bounds and facet count. Three mesh tests covered OBJ, ASCII and binary STL, transformed multipart 3MF, invalid files and unsafe archives.
- PASS for 6 Node relay tests, 6 SQL scripts and 7 offline workflow checks using the actual retry workflow shell and fixture responses. No external cron call was made.

### Final local test run

- PASS for a two-plate project combining STEP and IGES. Both conversions and both Bambu slices completed on separate plates. The cart persisted after refresh. After interrupting bank selection and resuming the same purchase at 390 px in Chromium, the test bank approved a single payment. The resulting two distinct order numbers shared one payment and one grouped PDF invoice. All six local guest purchase fixtures had a paid timestamp at the end of this run.
- PASS for npm test in a disposable project copy with a separate schema-only Supabase database. 98 files and 838 tests passed, including 27 database, RLS and payment flow tests. The initial copy lacked the invoice fonts. Restoring the existing public/fonts assets fixed those four fixture failures. Vitest now leaves root Playwright and node:test specs to their own runners. This supersedes the earlier Vitest failures.
- PASS for 11 Classic Quote and 3D Shop Playwright tests in Chromium and the same 11 in the Mobile Safari WebKit project. These used local product fixtures and a loopback TLS proxy for WebKit. Other Playwright suites were not rerun. No physical phone was connected.
- PASS for the standard Next production build, TypeScript during build, targeted ESLint, git diff whitespace checks and a byte-for-byte regeneration of Quote-Studio.html from its sources in the isolated copy.
- PASS for a separate persistent conversion virtual environment built from the worker requirements, pip check, three mesh tests and two CAD tests. The running relay configuration was not changed.

### Remaining release gates

1. Keep the existing public release unchanged. The previous protected build predates Phase 6. The owner must separately approve a public cutover and any Live Mode change. Rotate previously shared credentials in their respective providers before release.
2. Take a fresh production backup and compare the deployed schema with the migration ledger. Do not replay previously applied migrations. Drain queued jobs and open upload reservations. Apply missing prerequisites and Phase 6 migrations in chronological order in staging first. The matching web and worker releases require the new slots, submission clock and cleanup functions.
3. Supply a dedicated stable FLUX_STUDIO_TRACKING_KEY and the absolute FLUX_CONVERSION_PYTHON path in the correct secret stores. Check worker isolation and queue heartbeat after a controlled restart. Preserve the pricing and payment safety gates. Roll out only to an isolated protected candidate with test data first.
4. Verify hosted signed URL transfers, CORS, callback origin, live worker connectivity and provider-to-endpoint webhook delivery. Local signed webhook replay is not evidence of external delivery. Test on real Android and iPhone hardware. Repeat authenticated checkout and guest claim on that candidate.
5. Keep unresolved provider orders protected. The retry check reconciles captures when the session returns and webhook verification can finish a purchase independently. The system does not yet expire abandoned provider orders automatically. A gateway order that can still settle must not lose its production files. Review outstanding payments before any cleanup or rollback.
6. If errors occur, disable new guest admissions and preserve verification, tracking, pending orders and paid storage. Do not roll back by dropping guest tables or reverting ownership constraints while paid guest rows exist.

## Public Test Mode deployment · 19 December

The owner authorized public activation of Phase 6 with Razorpay Test Mode only. The production public and migration schemas were dumped and encrypted before applying 13 pending migrations through 20261219010700. The archive was read through pg_restore and its checksum verified. The migration batch was first rolled back and then committed with history. The local relay was restarted with the persistent conversion interpreter.

Deployment dpl_3UBfnsz2weErG5SoCFxKjJDKgEpR was promoted to flux3d.in. This supersedes the earlier protected-only deployment notes. Deployment-specific overrides enable guest features and explicitly opt into sandbox payments. Keep the matching runtime and build flags together for subsequent deployments. No Live Mode activation was performed. The pre-deployment patch predates this release and must not be deployed as the current version.

Sandbox orders use TEST-prefixed numbers, a test invoice and a database hold at pending_review. The trigger blocks printing, shipping and tracking assignment. Signed-in Studio test checkout skips order notifications, offer consumption and server purchase analytics. Test rows exist in the shared database and must be excluded from real sales reporting. Before switching modes, reconcile pending attempts, rotate credentials, disable both test checkout flags and verify the matching payment keys, webhook and tracking configuration. Public access alone does not confirm external webhook delivery.

Public follow-up dpl_G8JC8BXmjU2d6WU6as8M94fXbaFt supersedes the first deployment. Dedicated sensitive FLUX_TEST_RZP_* credentials apply to shared Razorpay config during test opt-in. Public guest STEP slicing, pricing, saved cart and Review total form passed. Public payment completion and webhook delivery unverified. 191 payment and quote tests and TypeScript passed.

## Git deployment follow-up

Production project settings now persist Studio public access, pricing, guest slicing, cart, checkout, formats and both Test Mode flags across Git deployments. Razorpay Test API reported an active Flux3D webhook subscribed to payment.captured, order.paid and payment.failed. A fresh external delivery remains unverified. No production purchase was created during this check.

Vitest passed 814 cases on the main run. The remaining three suites initially lacked a running database. All 27 cases passed on rerun against the restored isolated fluxphase6qa stack. Six Node worker tests and five Python conversion tests passed.
