# Flux3D Studio checkout verification, 18 December 2026

Public pricing v2 remains off. The earlier [Phase 4 Vercel build](https://flux3d-4bojb9czk-harshalthitames-projects.vercel.app/admin/quote-studio) used production configuration with no domain promotion. Supabase migrations 20261218034642 and 20261218094224 were applied and verified. The Ubuntu relay was restarted with the existing key after its pending queue drained. No real payment was taken and no customer order was inserted.

## Bambu Studio comparison

The worker and a separate Bambu Studio CLI run used the same 0.4 mm nozzle profiles, textured PEI, 15% grid infill, two walls, automatic brim and tree supports. The overhang has a 10 × 10 × 20 mm stem and a 46 × 16 × 4 mm top. The table shows matching values from both runs, rounded to 0.01 g and one second.

| Model            | Printer   | Material | Layer mm | Grams | Seconds | Layers |
| ---------------- | --------- | -------- | -------: | ----: | ------: | -----: |
| Dense 20 mm cube | A1        | PLA      |     0.20 |  3.69 |    1173 |    100 |
| Overhang         | A1        | PLA      |     0.20 |  5.32 |    1894 |    120 |
| Overhang         | X1 Carbon | PETG     |     0.20 |  5.47 |    2146 |    120 |
| Overhang         | A2L       | PLA      |     0.24 |  5.33 |    1621 |    100 |

All three overhang runs generated supports. The cube's 3MF metadata also reported 3.69 g and 1173 seconds. These tests use the same Bambu installation and profile loader. Physical filament use and print duration remain unmeasured.

## Storage, load and recovery

- A 52,215,084-byte binary STL used the signed encrypted upload path against the real private bucket with a fresh test namespace. The upload took 38.51 seconds. Upload, local isolated slice, retained file and verification together took 179.04 seconds. The SHA-256 matched. The separate original STL upload took 38.47 seconds. Signed download returned identical bytes. Anonymous download and a duplicate non-overwrite write were refused. All test objects were removed.
- Ten overlapping synthetic local slicer submissions used distinct sizes. Six were accepted immediately and four received HTTP 429. All ten returned the correct dimensions and layers after retry. This exercises one worker, without ten separate authenticated browser sessions. Queue admission at the remote API is still approximate. Test a sustained multi-user workload before promising throughput.
- Chromium mobile emulation at 390 × 844, DPR 3, SwiftShader, with the same dense STL and a two-frame wait measured 9.165 s before and 3.971 s after coalescing redraws, lowering the dense preview pixel ratio and disabling its shadows. A repeat took 3.334 s. No horizontal overflow. A 1.29 s main-thread task remained on the repeat. This is a local sample, not a hardware phone benchmark.
- Offline relay tests include owner and expiry validation, recovery after interrupted transfers and reusing completed slices. Workbench browser checks passed support paths, orientation, multiple parts, multiple plates and pricing. Separate browser checks simulated the network for Add to cart and Buy now.

## Checkout and release limits

- A simulated captured payment tested a two-plate order, address save, admin originals, group totals and duplicate verification. A temporary PostgreSQL table copied the live order defaults, indexes and constraints. It accepted two rows, one group and one payment of ₹5,489.10. The transaction was rolled back. The payment identifiers are unique and belong to the lead order.
- In isolated PostgreSQL, the restrictive policy rejected direct Studio inserts, other-owner quotes and protected paths. It allowed the expected legacy, Classic and service-role cases. The dedicated Studio restriction leaves legacy order insert permissions in place. Review legacy payment-field permissions separately before changing the old checkout.
- Tests cover safe courier URLs, audit logging, payment mismatches and retries.

## Razorpay Test Mode follow-up

The original public release at commit `9b0fd0ea` was rebuilt and assigned to flux3d.in after updating its server-side webhook secret. The staged Studio build was kept separate. The deployment still serves the previous public pricing flow.

- The replacement Test Mode credentials authenticated successfully. Two separate test orders used the same two-plate fixture and ₹5,489.10 total. Razorpay Standard Checkout ran in Chromium with its demo netbanking page. The application verified the returned signatures and fetched the captured amounts from Razorpay. The cart, addresses, saved orders, admin records and outbound notifications in the harness were isolated fixtures.
- The first checkout succeeded, but the deployed webhook initially returned HTTP 400. After the deployment, a deliberately invalid signature returned 400, a correctly signed diagnostic event returned 200 and replaying that event returned 200 with the duplicate flag.
- The second order failed deliberately and then succeeded on retry under the same Razorpay order ID. Supabase recorded verified and processed payment.failed, payment.authorized, payment.captured and order.paid events. These real Test Mode deliveries verify ingestion. The payment attempts in the harness were isolated, so production customer orders were not modified.
- The first full Test Mode refund was processed for ₹5,489.10. The endpoint received verified refund.created and refund.processed events. The second test payment remained captured. Its refund was rejected with HTTP 400 (invalid request sent). No real funds moved.
- 67 payment and Studio regression tests passed.

## Signed-in checkout and fulfilment

A separate production build ran locally with loopback Supabase, the public schema, selected pricing configuration and synthetic buyer, unrelated buyer and admin accounts. The local copy used a loopback CSP and local storage. A dedicated relay used Bambu Studio. Razorpay ran in Test Mode. Production customers and production orders were excluded. No messages or packages were sent.

| Path                                              | Prints | Delivery | Test capture | Local order rows              |
| ------------------------------------------------- | -----: | -------: | -----------: | ----------------------------- |
| Buy Now, new address, 28 mm cube                  | ₹49.69 |   ₹99.00 |      ₹148.69 | FLX-2026-001                  |
| Add to Cart, saved address, 28 mm and 22 mm cubes | ₹81.70 |   ₹99.00 |      ₹180.70 | FLX-2026-002 and FLX-2026-003 |

- Both checkouts used A1, white PLA, 0.20 mm layers and 15% infill. Three accepted quotes and three converted cart rows produced two paid groups. Each group had one payment ID and one delivery charge.
- The first callback originally left the attempt pending. A server-side Razorpay lookup confirmed capture and the corrected transition was replayed twice against the local attempt. The second purchase recorded paid automatically. After an HTTP 504 opening the test gateway, the gateway reported zero payments and zero amount paid before retry. No duplicate charge appeared.
- Admin downloaded both original models byte-for-byte and the sliced job input plates. Admin saw the print settings and costs. Buyer and unrelated buyer received HTTP 403 for admin files. The unrelated buyer received HTTP 404 for invoices.
- Admin advanced both groups to printing and shipped with a synthetic courier link. Customer tracking displayed that link. Chromium and WebKit at 390 CSS pixels showed the group total and tracking without horizontal overflow.
- Corrected paise in the buyer UI, invoice totals and amount in words. Production costs come from the private pricing snapshot for Admin. The buyer sees the print subtotal without placeholder zero costs.
- Four concurrent buyer downloads returned HTTP 200. Requests for either plate in the second group produced INV-S2026-002 and ₹180.70. The first group produced INV-S2026-001 and ₹148.69. Each PDF showed the correct amount in words. The Studio series uses the configured prefix, S and the unique lead order serial. Only the lead row stores the number. Check the series with the business before release.
- The production build, TypeScript check, targeted ESLint, 242 Vitest cases and five relay tests passed.

## Phase 5 · Browser interruption and recovery

A signed-in local buyer uploaded a 25 mm cube, used the saved address and completed a ₹138.07 Razorpay Test Mode payment. The test closed the browser before the checkout callback completed. The provider reported one captured payment. The isolated database showed a pending attempt without an order.

Two locally signed events representing payment.captured and order.paid ran concurrently against the local production build. Each handler checked the saved attempt, buyer, payment, order, currency and total against the capture and provider. This was a local replay using the actual test payment. Razorpay did not deliver directly to localhost.

- Invalid signature returned HTTP 400. Concurrent verified events both returned 200. Replaying either returned duplicate. Exactly one confirmed order FLX-2026-004 appeared with ₹138.07 paid, one accepted quote and a converted cart.
- The buyer could access the recovered order and invoice INV-S2026-004. Admin downloaded the original STL with identical bytes. Across all three test purchases the database contained four plates, three paid captures and ₹467.46 in test payments.
- A failed webhook processor returns a retryable error. The handler must receive a verified event or browser callback to finalize a purchase. No scheduled reconciliation for a total delivery outage was tested.

## Admin costs and notifications

- Migration 20261218145500 was first tested on the local Supabase project. Admin enters actual material, machine, labour, shipping, payment fees and other costs for the entire group. The figure is revenue excluding saved GST less entered costs. It excludes unentered expenses. Unpaid, cancelled, refunded and unreconciled groups do not show a profit.
- The paid two-plate group showed ₹180.70 collected, ₹163.00 saved costs and ₹17.70 profit after reload at 390 CSS pixels. Anonymous and authenticated database roles have no direct access to the cost table.
- Buyer and unrelated buyer received 403 on notification history and retry. Admin received 200 for history and 409 for retry without a failed job. Custom order WhatsApp notifications check profile opt-in and the linked phone.
- Local provider credentials for outbound messaging were intentionally absent. The first run logged duplicate order confirmation requests. The cart now requests a receipt only from the payment helper and owns both confirmations. Mock tests verified one call per confirmation after repeat verification and a two-plate receipt with ₹99 delivery, ₹2 test GST and ₹180.70 total. External delivery is unverified.
- Local production build, TypeScript, targeted ESLint, 280 Vitest tests and five relay tests passed. Six checkout and receipt cases passed again after strengthening replay assertions. The local public schema archive was readable with pg_restore. This is separate from production backups.

## Phase 5B · Protected release candidate

[Open Instant Quote on the protected candidate](https://flux3d-7z0b0ewfj-harshalthitames-projects.vercel.app/instant-quote). Vercel SSO returned 302 without deployment access. This deployment uses production services and a deployment-only pricing flag. The public domain and www still pointed to commit `9b0fd0ea` with v2 pricing off. No live charge or customer order was created in these checks.

| Check             | Evidence                                                                                                                                                                                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database          | Encrypted PostgreSQL 17 dump before the migration. SHA-256 and full archive read passed. An isolated restore of the materials table returned five distinct rows, matching the source count. Storage bucket files are outside the database dump.                                       |
| Admin costs       | Rehearsed and rolled back migration 20261218145500, then committed it with migration history. RLS enabled, anon and authenticated denied direct access, service role allowed SELECT and INSERT. REST probes returned 401 for anonymous and 200 for server.                            |
| Guest access      | Worker online. Studio 200, pricing 403, upload 401, notification history 401, original file 401, invoice 401 and delivery redirect 307.                                                                                                                                               |
| Webhook           | A synthetic diagnostic signed locally against the candidate produced 400 with a bad signature, 200 with a valid signature and 200 with the duplicate flag on replay. One verified and processed diagnostic event persisted. This does not prove direct Razorpay delivery through SSO. |
| Browser           | Chromium and WebKit at 390 × 844 loaded five material options and requested sign-in before slicing. Chromium opened the 52,215,084-byte STL locally in 3.33 seconds in one run. The two engines showed no horizontal overflow.                                                        |
| Concurrent guests | Three separate Chromium sessions opened the Instant Quote iframe at widths 375, 414 and 1280. Each showed its own 22, 25 or 28 mm STL. No upload or paid checkout was attempted in those sessions.                                                                                    |

The backup and recovery key are stored separately on the operator workstation. Retain both securely. A full disaster recovery rehearsal, including Storage object recovery, is still outstanding.

## Remaining release checks

1. Rotate shared credentials and database webhook credentials through their respective secret stores.
2. Test the protected candidate with approved test accounts and a test webhook destination accessible to Razorpay. Repeat signed-in concurrent uploads, payment retry and browser interruption. Keep production customers and fulfilment separate from testing.
3. Verify notification delivery to approved recipients and test on physical Android and iPhone devices.
4. Keep public pricing and Live Mode disabled pending launch approval.
