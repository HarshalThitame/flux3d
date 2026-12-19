import {
  convertedPath,
  originalPath,
  storedManifest,
} from "@/lib/quote/studio-sources";
import { NextResponse } from "next/server";
import { getAdminApiErrorResponse } from "@/lib/admin/api";
import { getAdminOrderFileDownloadUrl } from "@/lib/admin/files";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import { requireAdminRequest } from "@/lib/admin/request";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ orderId: string }> },
) {
  const auth = await requireAdminRequest();
  if ("response" in auth) return auth.response;

  try {
    const { orderId } = await params;
    const supabase = createAdminSupabaseClient();
    const { data, error } = await supabase
      .from("orders")
      .select(
        "file_url,user_id,quote_version_id,studio_purchase_id,studio_plate_id",
      )
      .eq("id", orderId)
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }

    if (!data?.file_url) {
      return NextResponse.json(
        { error: "Order file not found." },
        { status: 404 },
      );
    }

    const query = new URL(request.url).searchParams;
    const converted = query.has("converted");
    const original = query.get(converted ? "converted" : "original");
    const downloadPath = converted ? convertedPath : originalPath;
    const headers = {
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    };
    if (original !== null && data.studio_purchase_id && data.studio_plate_id) {
      if (!/^(0|[1-9]\d?)$/.test(original))
        return new Response(null, { status: 404 });
      const { data: purchase } = await supabase
        .from("studio_guest_purchases")
        .select("session_id,plates")
        .eq("id", data.studio_purchase_id)
        .not("paid_at", "is", null)
        .single();
      const line = purchase?.plates.find(
        (p: { id: string }) => p.id === data.studio_plate_id,
      );
      const parsed = storedManifest.safeParse(
        line?.plate.version.model_metadata.originals,
      );
      const index = Number(original);
      if (
        !purchase ||
        !parsed.success ||
        !parsed.data[index] ||
        (converted && !parsed.data[index].convertedDigest)
      )
        return new Response(null, { status: 404 });
      const { data: link } = await supabase.storage
        .from("quote-models")
        .createSignedUrl(
          downloadPath(purchase.session_id, data.studio_plate_id, index),
          60,
          {
            download: converted
              ? parsed.data[index].name + ".stl"
              : parsed.data[index].name,
          },
        );
      if (!link) return new Response(null, { status: 404 });
      return NextResponse.redirect(link.signedUrl, { headers });
    }
    if (original !== null) {
      if (
        !/^(0|[1-9]\d?)$/.test(original) ||
        !data.quote_version_id ||
        !data.user_id
      )
        return new Response(null, { status: 404 });
      const index = Number(original);
      const { data: version, error: lookupError } = await supabase
        .from("quote_versions")
        .select("model_metadata")
        .eq("id", data.quote_version_id)
        .eq("order_id", orderId)
        .eq("user_id", data.user_id)
        .eq("status", "accepted")
        .eq("profile_versions->>source", "studio-v2")
        .maybeSingle();
      if (lookupError) throw Error("Could not load the order files.");
      const parsed = storedManifest.safeParse(
        version?.model_metadata?.originals,
      );
      if (
        !parsed.success ||
        !parsed.data[index] ||
        (converted && !parsed.data[index].convertedDigest)
      )
        return new Response(null, { status: 404 });
      const { data: link, error: signError } = await supabase.storage
        .from("quote-models")
        .createSignedUrl(
          downloadPath(data.user_id, data.quote_version_id, index),
          60,
          {
            download: converted
              ? parsed.data[index].name + ".stl"
              : parsed.data[index].name,
          },
        );
      if (signError || !link) throw Error("Could not sign the original file.");
      return NextResponse.redirect(link.signedUrl, { headers });
    }
    const downloadUrl = await getAdminOrderFileDownloadUrl(data.file_url);
    return NextResponse.redirect(downloadUrl, { headers });
  } catch (error) {
    return getAdminApiErrorResponse(error);
  }
}
