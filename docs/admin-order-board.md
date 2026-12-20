# Admin order board

## Release sequence

1. Apply `supabase/migrations/20261220000100_admin_order_board.sql` to staging after the Studio test-order migration. The read function requires the quote, shelf, customer, profile and OMS tables. Schedule index creation for a quiet period on a large orders table.
2. Verify that `service_role` can execute both RPCs and that anonymous and signed-in customer roles cannot. The browser calls the admin-guarded orders API. The database functions run with invoker permissions.
3. Deploy the application after the PostgREST schema cache recognizes both functions. Use a signed-in administrator to check an Instant Quote, a shop order, a WhatsApp order and a custom order. Compare filtered exports to the list. On staging, save a plan in two sessions and confirm the stale revision fails.
4. Roll back the application first if necessary. The two new planning tables are additive. Keep them to preserve operational history.

## Operating rules

- Instant Quote uses one row per cart, with a fallback to the item ID. A material or finish filter finds matching carts and keeps all their items. Dates represent placement in India. Dispatch today uses the planned deadline in India.
- WhatsApp is a channel across shop and custom orders. Each source record keeps its own detail link. There is no automatic reconciliation of orders entered independently in two systems.
- Filtered counts precede queue selection. Queues overlap. Net receipts and the workload breakdown use the selected queue. Receipts use paid quote and shop totals less recorded refunds, and OMS amount paid less refunds. Test, cancelled, returned and fully refunded orders are excluded. This is an operational metric by order placement date.
- Production plans cover eligible paid quotes. Printer names are manual. Estimates describe full jobs, with material consumption shown where recorded. There is no machine telemetry. Requeueing a failed job increments its reprint count. Each save records a revision and administrator. Planning never changes customer status.
- Quote changes use the existing realtime subscription. The visible tab also reconciles all sources every minute. Alerts are computed on read. No new outgoing messages or background workers are configured.
- Selections are page scoped. CSV, Excel and PDF exports allow up to 5,000 matching orders and reject larger exports.

## Repeatable checks

Run the following from the repository root. The SQL test uses a disposable local PostgreSQL instance and synthetic rows.

```bash
npx vitest run src/app/api/admin/orders/export/route.test.ts src/lib/admin/__tests__
npx tsc --noEmit
work=$(mktemp -d)
npm install --prefix "$work" @electric-sql/pglite@0.6.3
mkdir -p "$work/supabase/tests" "$work/supabase/migrations"
cp supabase/tests/admin_order_board.mjs "$work/supabase/tests/"
cp supabase/migrations/20261220000100_admin_order_board.sql "$work/supabase/migrations/"
node "$work/supabase/tests/admin_order_board.mjs"
```
