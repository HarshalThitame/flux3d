import type { BlogPost } from "@/lib/blog/types";
import Collection from "../collection/Collection";

const introductions: Record<string, { headline: string; lead: string }> = {
  "3d-printing-tolerances-clearances-test-coupons": {
    headline: "Will the parts fit?",
    lead: "Print just the joint first. Learn what to measure and how to adjust the gap before you print the whole assembly.",
  },
  "material-selection-industrial-3d-printing-india": {
    headline: "What should you print it in?",
    lead: "Start with the job your part will do. Compare materials by heat exposure, strength and cost for industrial use in India.",
  },
  "pla-vs-petg-how-to-choose": {
    headline: "PLA or PETG?",
    lead: "A display model and a clip you flex every day have different needs. Compare finish, toughness and ease of printing.",
  },
};
export default function BlogLightClient({
  posts,
  page,
  totalPages,
}: {
  posts: BlogPost[];
  page: number;
  totalPages: number;
}) {
  const items = posts.map((post) => {
    const date = new Date(post.published_at || post.created_at);
    const published = Number.isNaN(date.getTime())
      ? ""
      : date.toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "Asia/Kolkata",
        }) + " · ";
    return {
      id: post.id,
      title: post.title,
      summary: post.excerpt || post.meta_description || "",
      category: post.category?.trim() || "Journal",
      meta:
        published +
        (post.reading_time_minutes || post.read_time || 1) +
        " min read",
      keywords: [post.focus_keyword, ...(post.tags || [])].join(" "),
      image: post.featured_image || "/studio/materials/bambu.webp",
      alt: post.featured_image
        ? post.featured_image_alt || post.title
        : "Orange PLA filament reel",
      href: "/blog/" + post.slug,
      ...introductions[post.slug],
    };
  });
  return <Collection items={items} blog page={page} totalPages={totalPages} />;
}
