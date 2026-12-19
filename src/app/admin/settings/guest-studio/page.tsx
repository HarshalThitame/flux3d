import {
  requireAdminUser,
  createAdminSupabaseClient,
} from "@/lib/admin/server";
import { guestControls, controlsSchema } from "@/lib/quote/guest-controls";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

async function save(form: FormData) {
  "use server";
  await requireAdminUser();
  const next = controlsSchema.parse({
    slicing: form.has("slicing"),
    checkout: form.has("checkout"),
    tracking: form.has("tracking"),
    file_mb: Number(form.get("file_mb")),
    hourly: Number(form.get("hourly")),
    guest_active: Number(form.get("guest_active")),
    account_active: Number(form.get("account_active")),
    account_hourly: Number(form.get("account_hourly")),
    session_hours: Number(form.get("session_hours")),
    formats: form.getAll("formats"),
  });
  const { error } = await createAdminSupabaseClient()
    .from("studio_guest_controls")
    .update(next)
    .eq("singleton", true)
    .select("singleton")
    .single();
  if (error) throw Error("Could not update guest settings.");
  revalidatePath("/admin/settings/guest-studio");
  redirect("/admin/settings/guest-studio?saved=1");
}

export default async function GuestSettings({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  await requireAdminUser();
  const controls = await guestControls();
  return (
    <main className="mx-auto max-w-3xl p-6 text-slate-900">
      <h1 className="text-2xl font-bold">Quote Studio · Guest settings</h1>
      <p className="my-4 text-sm text-slate-600">
        Deployment flags also apply. Saving here cannot launch Studio or enable
        live payments.
      </p>
      {(await searchParams).saved === "1" && (
        <p role="status" className="text-green-700">
          Settings saved
        </p>
      )}
      <form
        action={save}
        className="mt-5 space-y-6 rounded-2xl border bg-white p-6"
      >
        {(["slicing", "checkout", "tracking"] as const).map((key) => (
          <label className="block" key={key}>
            <input type="checkbox" name={key} defaultChecked={controls[key]} />{" "}
            Allow guest {key}
          </label>
        ))}
        <div className="grid gap-4 sm:grid-cols-2">
          {(
            [
              ["file_mb", "Guest upload limit (MiB)", 50],
              ["hourly", "Guest slices and conversions per hour, each", 60],
              ["guest_active", "Simultaneous jobs per guest", 4],
              ["account_active", "Simultaneous jobs per account", 8],
              ["account_hourly", "Account requests per hour, per type", 120],
              ["session_hours", "New guest session length (hours)", 24],
            ] as const
          ).map(([key, label, max]) => (
            <label className="text-sm" key={key}>
              {label}
              <input
                type="number"
                required
                min={1}
                max={max}
                name={key}
                defaultValue={controls[key]}
                className="mt-2 block w-full rounded-xl border p-3"
              />
            </label>
          ))}
        </div>
        <fieldset>
          <legend>Additional model formats</legend>
          <p className="my-2 text-sm text-slate-600">
            STL is the standard plate format. STEP includes STP and IGES
            includes IGS.
          </p>
          {(["obj", "3mf", "step", "iges"] as const).map((f) => (
            <label key={f} className="mr-5">
              <input
                type="checkbox"
                name="formats"
                value={f}
                defaultChecked={controls.formats.includes(f)}
              />{" "}
              {f.toUpperCase()}
            </label>
          ))}
        </fieldset>
        <button className="rounded-xl bg-violet-700 px-5 py-3 text-white">
          Save settings
        </button>
      </form>
    </main>
  );
}
