// Standalone, disposable PostgreSQL test. Run with @electric-sql/pglite 0.6.3 installed.
// This never connects to a project or loads environment credentials.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
try {
  await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to service_role;
create table orders(id uuid primary key,group_id uuid,created_at timestamptz,grand_total numeric,
final_price numeric,total_price numeric,cart_discount numeric,coupon_discount numeric,offer_discount numeric,
delivery_charge numeric,payment_refund_amount_paise bigint,cancel_requested boolean,studio_test boolean,
slicer_time_seconds int,estimated_time numeric,consumed_material_grams numeric,material text,post_processing_level text,
order_number text,full_name text,phone text,user_id uuid,status text,payment_status text,tracking_number text,
notes text,courier_name text,file_url text,color text,quantity int,infill int,layer_height numeric);
create table profiles(id uuid,full_name text,phone_number text,email text);
create table customers(id uuid,full_name text,phone text,email text,user_id uuid);
create table shelf_orders(id uuid,order_source text,order_number text,shipping_address jsonb,user_id uuid,
order_status text,fulfilment_status text,payment_status text,placed_at timestamptz,total_amount numeric,
payment_refund_amount_paise int,tracking_number text,courier_name text,shipping_charge numeric,discount_amount numeric,subtotal numeric);
create table oms_orders(id uuid,source text,order_number text,status text,payment_status text,
order_date timestamptz,created_at timestamptz,total_amount numeric,amount_paid numeric,refunded_amount numeric,
shipping_cost numeric,discount numeric,subtotal numeric,customer_id uuid,archived_at timestamptz);
grant update on orders to service_role; grant select on orders,profiles,customers,shelf_orders,oms_orders to service_role;
`);
  await db.exec(
    readFileSync(
      new URL(
        "../migrations/20261220000100_admin_order_board.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(`
insert into orders(id,group_id,order_number,material,status,payment_status,created_at,grand_total,estimated_time)
select gen_random_uuid(),md5((i/2)::text)::uuid,'F3D-'||(i/2),case when i%2=0 then 'PLA' else 'PETG' end,
'confirmed','paid','2026-12-19T18:30Z'::timestamptz+i*interval '1 second',i,1.5 from generate_series(0,999)i;
insert into orders(id,created_at,status,grand_total,payment_status,studio_test)
values(gen_random_uuid(),'2026-12-19T18:29:59.999Z','pending_review',99,'paid',true);
insert into shelf_orders(id,order_source,order_number,order_status,fulfilment_status,payment_status,placed_at,total_amount,payment_refund_amount_paise)
values(gen_random_uuid(),'whatsapp','Shop1','confirmed','shipped','partially_refunded',now(),100,2500);
insert into oms_orders(id,source,order_number,status,payment_status,total_amount,amount_paid,refunded_amount,created_at)
values(gen_random_uuid(),'whatsapp','Custom1','DELIVERED','PAID',200,200,50,now());
set role authenticated;
`);
  const board = async (f = {}, page = 1) =>
    (await db.query("select admin_order_board($1,$2,25) b", [f, page])).rows[0]
      .b;
  await assert.rejects(board(), /permission denied/);
  await db.exec("set role service_role");
  const f = {
    source: "quote",
    sort: "highest",
    material: "PLA",
    dateFrom: "2026-12-20",
    dateTo: "2026-12-20",
  };
  const first = await board(f);
  assert.equal(first.total, 500);
  assert.equal(first.counts.confirmed, 500);
  assert.equal(first.rows[0].items.length, 2);
  assert.equal(first.rows[0].amount, 1997);
  assert.equal(first.revenue, 499500);
  assert.equal(first.hours, 1500);
  assert.equal(first.load[0].orders, 500);
  assert.equal(first.bySource.quote.receipts, 499500);
  assert.equal((await board(f, 20)).rows.at(-1).number, "F3D-0");
  assert.equal(
    (await board({ source: "quote", dateTo: "2026-12-19" })).revenue,
    0,
  );
  assert.equal((await board({ query: "F3D-499" })).total, 1);
  const wa = await board({ source: "whatsapp" });
  assert.equal(wa.total, 2);
  assert.equal(wa.revenue, 225);
  assert.equal(wa.counts.attention, 1);
  assert.equal((await board({ ids: [wa.rows[0].id] })).total, 1);
  const id = first.rows[0].id;
  const save = (version, stage) =>
    db.query(
      "select save_order_print_plan($1,gen_random_uuid(),$2,'A2L',now()-interval '1 day',now(),$3)",
      [id, version, stage],
    );
  await save(0, "failed");
  await assert.rejects(save(0, "ready"), /Plan changed/);
  await save(1, "queued");
  assert.equal((await board({ queue: "late" })).rows[0].reprints, 1);
  await save(2, "ready");
  assert.equal((await board({ queue: "ready" })).total, 1);
  assert.equal(
    (await db.query("select * from order_print_history")).rows.length,
    3,
  );
  assert.equal((await board({ ids: [id] })).rows[0].stage, "confirmed");
  console.log(
    "Passed grouped pagination, IST, revenue, permissions, alerts, production history and concurrency.",
  );
} finally {
  await db.close();
}
