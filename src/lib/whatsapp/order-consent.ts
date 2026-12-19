import { canonicalPhone } from "@/lib/account-linking/tokens";
import { createAdminSupabaseClient } from "@/lib/admin/server";

function recipient(phone: string) {
  const digits = canonicalPhone(phone);
  return digits.length === 10 ? "91" + digits : digits;
}

export async function canNotifyOrder(
  userId: string | null | undefined,
  phone: string | null,
) {
  if (!userId || !phone) return false;
  const { data, error } = await createAdminSupabaseClient()
    .from("profiles")
    .select("phone_canonical,whatsapp_opt_in")
    .eq("id", userId)
    .maybeSingle();
  const target = recipient(phone);
  return (
    !error &&
    target.length >= 10 &&
    data?.whatsapp_opt_in === true &&
    !!data.phone_canonical &&
    recipient(data.phone_canonical) === target
  );
}
