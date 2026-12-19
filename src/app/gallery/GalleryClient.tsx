import type { GalleryItem } from "@/lib/gallery/types";
import Collection from "../collection/Collection";

// Editorial captions for the original uploads. Published descriptions take precedence.
const captions: Record<
  string,
  { title: string; label: string; summary: string; position?: string }
> = {
  "039f4ea3-bf3a-409c-a761-0472fc6d2e8e": {
    title: "Spiral vase",
    label: "Home décor",
    summary:
      "Look at the ridges as they curve into the narrow waist. Light catches each twist, turning a single colour into alternating bands of gold and shadow.",
    position: "50% 62%",
  },
  "1b5cb28e-d6d5-4423-be32-0ddd1ddf18e4": {
    title: "Vase in progress",
    label: "In the making",
    summary:
      "The nozzle traces a ring of tiny folds. As the printer adds each layer, those folds build up into ridges along the wall of the vase.",
  },
  "6e4aad4d-47a1-4c83-9293-bc8d629a7584": {
    title: "Ganpati Bappa",
    label: "Sculpture",
    summary:
      "Warm light brings out the curves of Bappa’s trunk and ears. Notice how the small folds around the seated figure stand out against the glow.",
    position: "50% 71%",
  },
  "e76f5dcf-6131-43fa-8e80-1c167f6108da": {
    title: "Calendar",
    label: "Desk accessories",
    summary:
      "Raised dates cast small shadows on the white face of the calendar. The curved outline softens the straight rows of numbers.",
  },
  "f97f1ed1-07a5-41be-982a-96701567a24d": {
    title: "Mushak",
    label: "Sculpture",
    summary:
      "Mushak holds a tray above his head. Gold accents pick out the rim, necklace and waist against the white figure and its round base.",
    position: "50% 60%",
  },
};
export default function GalleryClient({ items }: { items: GalleryItem[] }) {
  const entries = items.map((item) => {
    const caption = captions[item.id];
    const title = item.title === "Vase" && caption ? caption.title : item.title;
    const summary =
      item.description?.trim() ||
      caption?.summary ||
      item.alt_text ||
      item.title;
    return {
      id: item.id,
      title,
      summary,
      image: item.image_url,
      video:
        item.id === "486f04ec-0189-4037-8796-6508f524aadb"
          ? "/gallery/ferrari-detail.mp4"
          : undefined,
      contain: [
        "486f04ec-0189-4037-8796-6508f524aadb",
        "1fd0ab04-ee81-4f91-a4ea-d10047c2a001",
      ].includes(item.id),
      position: caption?.position,
      alt: caption ? title : item.alt_text || title,
      category:
        item.category === "Studio work" && caption
          ? caption.label
          : item.category,
      meta: item.materials
        .map((v) => (v === "0.2" && caption ? "0.2 mm" : v))
        .join(" · "),
      keywords: item.category,
    };
  });
  const featured = entries.findIndex((e) => e.title === "Spiral vase");
  if (featured > 0 && !items[0].is_featured)
    entries.unshift(...entries.splice(featured, 1));
  return <Collection items={entries} />;
}
