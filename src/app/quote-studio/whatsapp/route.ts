import { getPublicSettings } from "@/lib/settings";
import { FALLBACK_SETTINGS } from "@/lib/settings-fallback";

// Resolve the contact only on click so opening Studio never waits on settings.
export async function GET() {
  const settings = await getPublicSettings();
  const digits = (
    settings.whatsappNumber ||
    settings.whatsappOrderNumber ||
    ""
  ).replace(/\D/g, "");
  const phone = digits.length === 10 ? "91" + digits : digits;
  const number = /^[1-9]\d{7,14}$/.test(phone)
    ? phone
    : FALLBACK_SETTINGS.whatsappNumber.replace(/\D/g, "");
  const chat = new URL("https://wa.me/" + number);
  chat.searchParams.set(
    "text",
    "Hi Flux3D! I'm using Instant Quote and need help with a 3D printing order.",
  );
  return Response.redirect(chat, 307);
}
