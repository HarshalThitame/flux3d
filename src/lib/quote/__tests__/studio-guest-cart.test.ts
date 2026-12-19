import { expect, it, vi } from "vitest";
import { repeatPlate, type GuestPlate } from "../studio-guest-cart";
import { defaults, type StudioSettings } from "../studio-pricing";

vi.mock("@/lib/admin/server", () => ({}));
vi.mock("../studio-access", () => ({}));

const settings = {
  studio_options: defaults,
  overhead_percent: 2,
  margin_percentage: 5,
  material_markup_percent: 0,
  post_processing_multipliers: {
    none: 0,
    sanded: 0.15,
    "sanded-painted": 0.35,
  },
} as StudioSettings;
const plate: GuestPlate = {
  item: {
    id: "p",
    name: "PLA",
    material: "PLA",
    color: "red",
    price: 0,
    quantity: 1,
  },
  version: {
    id: "p",
    config: { quantity: 1, printer: "A1" },
    expires_at: "2027-01-01",
    subtotal_paise: 0,
    pricing_snapshot: {
      settings,
      input: {
        printer: "A1",
        materialId: "pla",
        rate: 3.4,
        machine: 40,
        difficulty: 1.1,
        finish: "none",
        grams: 100,
        seconds: 18000,
        quantity: 1,
      },
    },
    authoritative_metrics: {
      plateCount: 1,
      billableMaterialGrams: 100,
      finishedPartWeightGrams: 90,
      elapsedSeconds: 18000,
    },
    model_metadata: { originals: [], storagePath: "private", digest: "test" },
  },
};
it("reprices repeats from saved measurements, preserving expiry and production references", () => {
  const next = repeatPlate(plate, 3);
  expect(next.version.subtotal_paise).toBe(173340);
  expect(next.item.price).toBe(1733.4);
  expect(next.version.authoritative_metrics).toEqual({
    plateCount: 3,
    billableMaterialGrams: 300,
    finishedPartWeightGrams: 270,
    elapsedSeconds: 54000,
  });
  expect(next.version.expires_at).toEqual(plate.version.expires_at);
  expect(next.version.model_metadata).toEqual(plate.version.model_metadata);
  expect(repeatPlate(next, 1).version.subtotal_paise).toBe(57780);
});
it.each([0, -1, 1.5, 101, NaN])("refuses invalid quantity %s", (n) =>
  expect(() => repeatPlate(plate, n)).toThrow(),
);
