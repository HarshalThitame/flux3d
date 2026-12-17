# Flux3D multi-plate slicing pilot

Open http://127.0.0.1:8791/ in a browser on the Ubuntu machine. Use trusted STL files only. The file:// version is an offline UI mockup. The Local badge indicates real slicing.

## Local service

- The user unit starts after login. Check it with `systemctl --user status flux3d-slicer`. Restart it with `systemctl --user restart flux3d-slicer`. Disable it with `systemctl --user disable --now flux3d-slicer`.
- The unit assumes the checkout is at %h/flux3d, Node 24 at /usr/bin/node, Ubuntu Python 3 and the Bambu Studio Snap. Build the UI with `cd quote-studio-preview && node build.cjs`. Install the unit by copying flux3d-slicer.service to ~/.config/systemd/user/, running `systemctl --user daemon-reload` and `systemctl --user enable --now flux3d-slicer`.
- Single worker, 32 MiB binary STL maximum, 5 outstanding jobs and 120 seconds per Bambu invocation. SQLite in ~/.local/state/flux3d-slicer resumes interrupted jobs. It clears the input blob after completion and expires job records after 24 hours during periodic cleanup. Working files use temporary directories under the home folder for Snap access. Inspect for leftover flux-slice-* directories after a hard kill.
- Open STL replaces the selected part. + STL adds parts. + Plate starts a plate with the selected files. Parts on a plate are packed in rows and exported as a combined Z-up binary STL. Each plate gets its own slice with the shared process and filament settings. Orbit changes the camera only. Auto orient scores axial directions and dominant faces for contact and overhangs.
- Auto supports use the printer preset. Choosing Off triggers a check on the active plate. Unsupported-region warnings come from Bambu. Absence of a warning cannot guarantee printability. The preview displays relative extrusion paths of support and raft features. The preview is omitted for more than 1.2 million segments. Support mass is an estimate. Total grams are checked against G-code and 3MF metadata.
- The estimate uses total grams including support, multiplied by the active admin material rate from Supabase. Each plate rounds to paise. Machine time is informational. The local worker reads NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY from the environment or .env.local and verifies the selected material and rate before queueing. Estimates do not authorize checkout.
- From quote-studio-preview run `node verify-workbench.cjs`, `node verify-orientation.cjs` and `node live.cjs` against the local service. `node flow.cjs` exercises the offline preview.

## Private Supabase pilot

The optional Next.js page at /admin/quote-studio and its /api/quote/studio handlers require an authenticated admin and a server-only FLUX_STUDIO_KEY. Use the same private random 32-byte hex value on the Next server and in ~/.config/flux3d/studio.env. Never prefix it with NEXT_PUBLIC. No production activation is implied by installing the local service.

One relay per key polls the private quote-models bucket. It encrypts each object with AES-256-GCM, binds its path to the ciphertext and removes the input after uploading the result. It drops pending jobs and results older than 24 hours while polling. Pilot limit is 4 MiB per exported binary STL. Interrupted work may be recomputed. No payments or orders are created. Keep relay keys through queue drain. The relay needs the Supabase URL and service-role credential on the server. Only the isolated CLI environment excludes site credentials.

Run the encrypted storage round-trip smoke test from the checkout with
`node --env-file=.env.local --env-file=$HOME/.config/flux3d/studio.env services/quote-worker/studio/pull.mjs --test`
against a dedicated idle test namespace. It transfers only a generated cube. A separate flux3d-relay.service is provided for the private pilot. Leave it off while the web entry point is disabled to avoid idle API calls.

Before public traffic, isolate the native slicer from personal files and the network, implement per-customer authorization and quotas, calibrate pricing and revalidate the slice at checkout. The existing signed production quote pipeline remains separate.
