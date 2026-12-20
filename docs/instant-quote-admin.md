# Studio owner dashboard

Open **Admin → Instant Quote** at `/admin/instant-quote`. This dashboard reads Studio journeys only. It does not change Classic Quote, the existing approval queue, pricing rules or customer file retention.

## Activation

1. Apply `supabase/migrations/20261220134349_studio_activity.sql` after the existing Studio guest checkout and test-order migrations in the intended Supabase environment. Verify the API schema cache sees `iq_board`. Avoid applying unrelated pending migrations.
2. Set server-only `FLUX_STUDIO_OWNER_ID` to the owner's existing Supabase Auth user UUID. The account must also have `profiles.is_admin` enabled. Never use a public environment variable. Leaving this blank disables the dashboard and recording.
3. Deploy the application and the included generated Studio HTML together. When updating Studio source, rebuild from `quote-studio-preview` using `node build.cjs`.
4. Check that a second user gets no dashboard data. Verify the owner sees an empty or populated board and that requests for this page and API bypass caches.
5. Use a test environment to import two files, duplicate one, slice, obtain a price, add to cart and open checkout. Inspect the timeline, original download, 3D plate, follow-up, payment mode and order. Confirm a test payment appears only when test checkouts are included and never contributes to live totals. Reload the customer page and confirm a new journey starts.

## Reading the numbers

- One journey is a public Studio document lifetime. Navigation that preserves the mounted Studio can preserve the journey. Reloads create new IDs. A journey is not a unique person. Earlier activity is not backfilled.
- Browser selection and import events are advisory. Local filenames and bytes are not sent to the activity endpoint. Processing uploads can be converted inputs or exported plates. The original file list comes from successfully verified cart saves. Repeated content counts once per journey in the distinct count. The Files view lists each saved occurrence.
- The 3D preview uses the prepared plate. Original CAD downloads require the stored file to still exist. Owner access logs record signed link issuance, not completed transfers. Each link expires in 60 seconds.
- Live activity shows events within five minutes, refreshed every ten seconds. Processing status comes from the existing relay pulse. Job outcomes are captured on result polls. A closed browser can leave an unobserved completion.
- Default report range is seven rolling days by latest customer Studio event. Choose Load all for this range when more than 100 journeys match. Range totals group sales with their journey, not by settlement date. A payment linked to a journey outside the range may not appear. Large full-range exports use browser memory.
- Revenue sums verified live order plate totals before refunds. Test checkouts are hidden by default. Unknown modes never contribute. Quotes use the latest pricing response. Margin uses configured pricing components including markup and excludes subsequent settlement adjustments. Use Payments for accounting.
- Reminders are dashboard indicators for the selected records at 9 am IST. There are no scheduled messages. WhatsApp opens the contact only when the owner chooses it.
- Activity writes are best effort. Monitor server logs for Studio activity warnings. Confirm retention requirements before enabling collection. The new tables retain metadata, including verified file names, independently of temporary model cleanup. No automatic metadata purge is installed.

## Rollback

Unset the owner UUID and restart the application to stop recording and block access without deleting existing records. No production table rollback is needed to disable this feature.
