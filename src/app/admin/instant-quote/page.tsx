import { notFound } from "next/navigation";
import { isStudioOperator } from "@/lib/quote/studio-activity";
import Board from "./Board";
export default async function Page() {
  if (!process.env.FLUX_STUDIO_OWNER_ID)
    return (
      <p>
        Set FLUX_STUDIO_OWNER_ID to the owner’s Supabase user UUID to enable
        Instant Quote reporting.
      </p>
    );
  if (!(await isStudioOperator())) notFound();
  return <Board />;
}
