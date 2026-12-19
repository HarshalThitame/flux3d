import { studioSettings } from "@/lib/quote/studio-settings";
import { getPublicQuoteMaterials } from "@/lib/public-materials";
import { requireAdminUser } from "@/lib/admin/server";
import Editor from "./Editor";

export default async function Page() {
  await requireAdminUser();
  const [config, materials] = await Promise.all([
    studioSettings().catch(() => null),
    getPublicQuoteMaterials(true),
  ]);
  if (!config || !materials.length)
    return (
      <p role="alert">
        Pricing unavailable. Check the Studio migration, business settings and
        active materials.
      </p>
    );
  return (
    <Editor
      initial={config.settings}
      revision={config.updated}
      materials={materials.map(
        ({ id, name, pricePerGram, machineRate, difficultyFactor }) => ({
          id,
          name,
          pricePerGram,
          machineRate,
          difficultyFactor,
        }),
      )}
    />
  );
}
