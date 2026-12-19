import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { seedTestData, cleanDb } from "./helpers";
import {
  LOCAL_SUPABASE_URL as LOCAL_URL,
  LOCAL_ANON_KEY,
  LOCAL_SERVICE_KEY as SERVICE_KEY,
} from "./env";

let sku: { id: string; product_id: string };
let serviceClient = createClient(LOCAL_URL, SERVICE_KEY);

beforeAll(async () => {
  serviceClient = createClient(LOCAL_URL, SERVICE_KEY);
  await cleanDb();
  await seedTestData();
  const { data, error } = await serviceClient
    .from("shelf_skus")
    .select("id,product_id")
    .eq("sku_code", "TP-RED")
    .single();
  if (error || !data) throw Error("Missing seeded SKU");
  sku = data;
});

afterAll(async () => {
  await cleanDb();
});

async function createRlsUser(email: string) {
  const client = createClient(LOCAL_URL, LOCAL_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const password = crypto.randomUUID() + "Aa1!";
  const address = crypto.randomUUID() + "-" + email;
  const { error } = await serviceClient.auth.admin.createUser({
    email: address,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  const { data, error: loginError } = await client.auth.signInWithPassword({
    email: address,
    password,
  });
  if (loginError || !data.user) throw Error("Local test sign-in failed");
  return { id: data.user.id, client };
}

describe("RLS: shelf_orders isolation", () => {
  let userA: { id: string; client: SupabaseClient };
  let userB: { id: string; client: SupabaseClient };

  beforeAll(async () => {
    userA = await createRlsUser("rls_a@test.com");
    userB = await createRlsUser("rls_b@test.com");

    // Use RPC to create orders (bypasses INSERT permission issues)
    const { error: errA } = await serviceClient.rpc(
      "create_shelf_order_atomic",
      {
        p_user_id: userA.id,
        p_order_number: "RLS-A-001",
        p_items: [
          {
            productId: sku.product_id,
            skuId: sku.id,
            quantity: 1,
            customizationText: null,
          },
        ],
        p_subtotal_paise: 10000,
        p_discount_amount_paise: 0,
        p_coupon_code: null,
        p_shipping_charge_paise: 0,
        p_total_amount_paise: 10000,
        p_shipping_address: {
          name: "A",
          phone: "9000000000",
          line1: "A St",
          city: "Mumbai",
          state: "MH",
          pincode: "400001",
        },
      },
    );
    if (errA) throw new Error(`Create RLS-A-001 failed: ${errA.message}`);

    const { error: errB } = await serviceClient.rpc(
      "create_shelf_order_atomic",
      {
        p_user_id: userB.id,
        p_order_number: "RLS-B-001",
        p_items: [
          {
            productId: sku.product_id,
            skuId: sku.id,
            quantity: 1,
            customizationText: null,
          },
        ],
        p_subtotal_paise: 20000,
        p_discount_amount_paise: 0,
        p_coupon_code: null,
        p_shipping_charge_paise: 0,
        p_total_amount_paise: 20000,
        p_shipping_address: {
          name: "B",
          phone: "9000000001",
          line1: "B St",
          city: "Delhi",
          state: "DL",
          pincode: "200001",
        },
      },
    );
    if (errB) throw new Error(`Create RLS-B-001 failed: ${errB.message}`);
  });

  it("user A sees only own orders", async () => {
    const { data } = await userA.client
      .from("shelf_orders")
      .select("order_number");
    const numbers = (data ?? []).map(
      (r: Record<string, unknown>) => r.order_number,
    );
    expect(numbers).toContain("RLS-A-001");
    expect(numbers).not.toContain("RLS-B-001");
  });

  it("user B sees only own orders", async () => {
    const { data } = await userB.client
      .from("shelf_orders")
      .select("order_number");
    const numbers = (data ?? []).map(
      (r: Record<string, unknown>) => r.order_number,
    );
    expect(numbers).toContain("RLS-B-001");
    expect(numbers).not.toContain("RLS-A-001");
  });

  it("service_role sees all orders", async () => {
    const { data } = await serviceClient
      .from("shelf_orders")
      .select("order_number");
    const numbers = (data ?? []).map(
      (r: Record<string, unknown>) => r.order_number,
    );
    expect(numbers).toContain("RLS-A-001");
    expect(numbers).toContain("RLS-B-001");
  });
});

describe("RLS: inventory_reservations isolation", () => {
  let userA: { id: string; client: SupabaseClient };
  let userB: { id: string; client: SupabaseClient };

  beforeAll(async () => {
    userA = await createRlsUser("rls_res_a@test.com");
    userB = await createRlsUser("rls_res_b@test.com");

    const { data: orderA } = await serviceClient.rpc(
      "create_shelf_order_atomic",
      {
        p_user_id: userA.id,
        p_order_number: "RLS-RES-A",
        p_items: [
          {
            productId: sku.product_id,
            skuId: sku.id,
            quantity: 1,
            customizationText: null,
          },
        ],
        p_subtotal_paise: 10000,
        p_discount_amount_paise: 0,
        p_coupon_code: null,
        p_shipping_charge_paise: 0,
        p_total_amount_paise: 10000,
        p_shipping_address: {
          name: "A",
          phone: "9000000000",
          line1: "A St",
          city: "Mumbai",
          state: "MH",
          pincode: "400001",
        },
      },
    );
    const orderIdA = orderA?.orderId as string | undefined;

    const { data: orderB } = await serviceClient.rpc(
      "create_shelf_order_atomic",
      {
        p_user_id: userB.id,
        p_order_number: "RLS-RES-B",
        p_items: [
          {
            productId: sku.product_id,
            skuId: sku.id,
            quantity: 1,
            customizationText: null,
          },
        ],
        p_subtotal_paise: 20000,
        p_discount_amount_paise: 0,
        p_coupon_code: null,
        p_shipping_charge_paise: 0,
        p_total_amount_paise: 20000,
        p_shipping_address: {
          name: "B",
          phone: "9000000001",
          line1: "B St",
          city: "Delhi",
          state: "DL",
          pincode: "200001",
        },
      },
    );
    const orderIdB = orderB?.orderId as string | undefined;

    expect(orderIdA).toBeTruthy();
    expect(orderIdB).toBeTruthy();
  });

  it("customers can see their own order but cannot enumerate internal reservations", async () => {
    const internal = await serviceClient
      .from("inventory_reservations")
      .select("id");
    expect(internal.error).toBeNull();
    expect(internal.data?.length).toBeGreaterThan(0);
    for (const customer of [userA, userB]) {
      const reservations = await customer.client
        .from("inventory_reservations")
        .select("id");
      if (reservations.error) expect(reservations.error.code).toBe("42501");
      expect(reservations.data ?? []).toHaveLength(0);
    }
    const { data: orders, error: err } = await userA.client
      .from("shelf_orders")
      .select("order_number");
    expect(err).toBeNull();
    expect(Array.isArray(orders)).toBe(true);
    const orderNumbers = (orders ?? []).map(
      (o: Record<string, unknown>) => o.order_number,
    );
    expect(orderNumbers).toContain("RLS-RES-A");
  });
});

describe("RLS: profiles isolation", () => {
  it("anon user cannot access profiles", async () => {
    const anon = createClient(LOCAL_URL, LOCAL_ANON_KEY);
    const { data } = await anon.from("profiles").select("id");
    expect(data ?? []).toHaveLength(0);
  });
});
