# Flux3D multi-plate slicing pilot

Open http://127.0.0.1:8791/ in a browser on the Ubuntu machine. Use trusted STL files only. The file:// version is an offline UI mockup. The Local badge indicates real slicing.

## Local service

- The user unit starts after login. Check it with `systemctl --user status flux3d-slicer`. Restart it with `systemctl --user restart flux3d-slicer`. Disable it with `systemctl --user disable --now flux3d-slicer`.
- The unit assumes the checkout is at %h/flux3d, Node 24 at /usr/bin/node, Ubuntu Python 3 and the Bambu Studio Snap. Build the UI with `cd quote-studio-preview && node build.cjs`. Install the unit by copying flux3d-slicer.service to ~/.config/systemd/user/, running `systemctl --user daemon-reload` and `systemctl --user enable --now flux3d-slicer`.
- Up to two simultaneous slices, 50 MiB binary STL maximum, 5 outstanding jobs and 120 seconds per Bambu invocation. Models over 8 MiB run alone. A second slice starts only with at least 1.25 GiB of available system RAM. SQLite in ~/.local/state/flux3d-slicer resumes interrupted jobs. It clears the input blob after completion and expires job records after 24 hours during periodic cleanup. Working files use temporary directories under the home folder for Snap access. Inspect for leftover flux-slice-* directories after a hard kill.
- Open STL replaces the selected part. + STL adds parts. + Plate starts a plate with the selected files. Parts on a plate are packed in rows and exported as a combined Z-up binary STL. Each plate gets its own slice with the shared process and filament settings. Orbit changes the camera only. Auto orient scores axial directions and dominant faces for contact and overhangs.
- Auto supports use the printer preset. Choosing Off triggers a check on the active plate. Unsupported-region warnings come from Bambu. Absence of a warning cannot guarantee printability. The preview displays relative extrusion paths of support and raft features. The preview is omitted for more than 1.2 million segments. Support mass is an estimate. Total grams are checked against G-code and 3MF metadata.
- The estimate uses total grams including support, multiplied by the active admin material rate from Supabase. Each plate rounds to paise. Machine time is informational. The local worker reads NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY from the environment or .env.local and verifies the selected material and rate before queueing. Estimates do not authorize checkout.
- From quote-studio-preview run `node verify-workbench.cjs`, `node verify-orientation.cjs` and `node live.cjs` against the local service. `node flow.cjs` exercises the offline preview.

## Website and Ubuntu relay

- Set a matching server-only FLUX_STUDIO_KEY (32 random bytes encoded as 64 lowercase hex characters) in the Next environment and ~/.config/flux3d/studio.env (mode 0600). Never use NEXT_PUBLIC for this secret. Keep the key stable until the queue drains. The relay also requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local. Keep quote-models private.
- Run one relay per key. Install flux3d-relay.service alongside flux3d-slicer.service, reload systemd user units and enable both. These units run in the user session. The PC needs power and internet. No inbound connections are required. Remote jobs run the Bambu CLI through isolated.py on Ubuntu x86-64 with Landlock ABI 3+, libseccomp.so.2 and the bambu-studio, mesa-2404 and gnome-46-2404 snaps. A sandbox failure fails the job. The loopback workbench still accepts trusted local files only.
- The relay subscribes to a private Supabase Broadcast channel. A wake after a committed upload drains pending jobs with two independent slots. The relay checks the backlog on subscription and reconnect, with 30-second recovery checks only while disconnected. It sends an independent heartbeat every 30 seconds. Stage events reach the browser through a receipt-checked event stream. The signed result endpoint remains authoritative. After 90 seconds without a heartbeat the Studio displays Offline. Inputs are encrypted with AES-256-GCM and bound to the storage path. Successful result storage triggers input removal. While running, the worker cleans expired objects after 24 hours. Interrupted work can be recomputed. A receipt expires 24 hours from submission even if the worker remains offline.
- Set FLUX_STUDIO_PUBLIC=1 in the Next server environment and redeploy to enable /instant-quote. Without this switch the existing checkout remains the default. /instant-quote?classic=1 and modelFile links always use the original flow. /admin/quote-studio remains available for admin testing with a configured key.
- Visitors can preview models. Sending a plate requires confirmation. Without guest slicing, it also requires sign-in. The pricing and checkout gates are documented below. Each input STL and exported binary plate is limited to 50 MiB. Above 4 MiB the browser encrypts the plate with a per-upload key and PUTs ciphertext to a signed Supabase URL. The authenticated queue entry stores the IV and tag separately. Unfinished uploads expire during worker cleanup after 24 hours. The worker deletes completed uploads after persisting results. A support preview exceeding the result size budget is omitted. The upload rate limits use the app rate limiter (per instance without Redis). Admission checks the queue at 24 pending jobs and is not atomic. Multi-plate submission is sequential. Keep the tab open for the next plate. Saved slices can retrieve the latest submitted request in the same tab.
- Run `node --test services/quote-worker/studio/relay.test.mjs` for offline tests. With the slicer running, use `FLUX_STUDIO_KEY=$(openssl rand -hex 32) node --env-file=.env.local services/quote-worker/studio/pull.mjs --test` for a real cube round trip in a separate test namespace. Do not run the smoke test on the live queue.

## Studio pricing v2

The local workbench and the public default continue to display filament estimates. The admin preview requests v2 slices. The public Studio requests them when the Next server has both `FLUX_STUDIO_PUBLIC=1` and `FLUX_STUDIO_PRICING=1`. The standalone worker does not need pricing or payment credentials.

### Rollout

1. Apply `supabase/migrations/20261218034642_studio_pricing.sql` to the target project before enabling the new flow. It adds options to the existing business settings, protects Studio snapshots and production objects, and adds two service-only functions. It leaves material and commercial rates unchanged.
2. Update the Ubuntu relay with the matching `src/lib/quote/studio-relay.mjs`. Restart the user relay service after active jobs drain. Keep the existing encryption key. Legacy results lack verified production bytes and require another slice.
3. Deploy the Next app with public pricing off. Review `/admin/settings/instant-quote`, especially zero machine rates. Shared business settings affect other storefronts. The setup fee, machine floor, printer overrides, IGST and quote lifetime are Studio options. Keep GST disabled until rates and invoice treatment have been confirmed.
4. In `/admin/quote-studio`, check one known STL, a project with multiple plates, an upload over 4 MiB and a queued job after reconnect. Verify the stored production STL, delivery, dashboard order and PDF against a Razorpay test payment on a staging account.
5. Enable the public pricing flag and redeploy after those checks. To roll back new submissions, unset the pricing flag and redeploy. Keep the database migration and checkout code for existing cart entries.

### Money and files

A set repeats each plate in the project. Total Bambu filament includes supports. The machine rate uses printer and material, then printer default, then the material rate. The server rounds each component per plate to paise before multiplying by sets. Manufacturing prices lock on cart insertion. Bulk tiers apply once across eligible Studio lines. Older Classic quotes already contain their own adjustments. Coupons, offers, the order floor, GST and destination-based delivery are resolved at checkout. The payment request must match the reviewed total.

The worker keeps an encrypted, authenticated copy of a successful v2 plate for up to 24 hours while the relay runs. Adding to cart verifies its SHA-256 digest and saves a private, write-protected STL under the owner's studio-locked folder. The existing cleanup cron checks expired Studio objects independently of legacy cleanup. It excludes active quotes, accepted quotes, orders and model library references. It allows an additional day after quote expiry.

### Offline checks

Run from the repository root. The browser test intercepts the slicer, pricing and navigation requests.

```sh
node --test services/quote-worker/studio/relay.test.mjs
node_modules/.bin/vitest run src/lib/quote/__tests__/studio*.test.ts
(cd quote-studio-preview && node build.cjs)
node quote-studio-preview/verify-pricing.cjs
```

### Phase 3 checkout

Deploy the migration and matching worker and web code together in a test environment first. Keep the public Studio switch off during verification. Open the original files and slice again for jobs created before the source manifest was added. The browser binds the ordered file names, sizes and SHA-256 hashes to the slice. When saving a project it sends the originals directly to private storage. The server verifies the saved bytes and stores the prepared plate separately. A matching hash verifies file identity. Use the prepared plate for production placement and the originals for editing.

Run `node quote-studio-preview/verify-pricing.cjs --cart` to exercise Add to cart. The default command exercises Buy now. Both use simulated services.

For an integrated test, use a test account and Razorpay test keys. Keep another item in the cart, buy a two-plate project, select a saved address and check the shipping and tax totals against the payment amount. Verify one order per plate, confirm that the other cart item remains, and compare downloaded originals with the source files using sha256sum. Check the process settings under Admin Orders. Add courier details and an HTTPS tracking link and confirm they appear under My Orders. Also verify that a customer session cannot access the admin download route.

### Repeatable production checks

Apply the Studio order access migration after the pricing migration. Deploy the matching server callback that writes paid orders using server credentials. See [the verification report](../../../docs/studio-production-testing-2026-12-18.md).

Use a quiet test window with the loopback slicer running. The first command queues ten synthetic jobs. The second uses a new private namespace in the configured Supabase bucket and transfers about 200 MB. Choose a fresh output path for the synthetic cube.

```sh
node services/quote-worker/studio/production-check.mjs
CHECK_STL=/tmp/flux-studio-50mb.stl node --env-file=.env.local services/quote-worker/studio/production-check.mjs --storage
node quote-studio-preview/verify-large-mobile.cjs /tmp/flux-studio-50mb.stl
```

## Phase 6 local validation and release dependencies

The isolated worker uses Python with the packages pinned in requirements-conversion.txt and an absolute FLUX_CONVERSION_PYTHON executable path. The service must be able to read the environment and execute the isolated child. Never add its credentials to a public build. Verify isolation on the target host before accepting uploads. Start the matching relay and web version together after the Phase 6 migrations. Drain the previous queue first.

Run the following checks from the repository root using an isolated Python environment.

```sh
"$FLUX_CONVERSION_PYTHON" -B services/quote-worker/studio/test_mesh_convert.py
"$FLUX_CONVERSION_PYTHON" -B services/quote-worker/studio/test_cad_convert.py
node --test services/quote-worker/studio/relay.test.mjs
```

The Admin concurrency controls count queued and processing work together. They do not run multiple Bambu processes. Originals, worker-converted STL files and production plates are separate private objects. Admin download links expire after one minute. The detailed release checklist and local evidence are in docs/studio-phase6-2026-12-18.md.
