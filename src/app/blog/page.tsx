import type { Metadata } from "next";
export const revalidate = 300;
import { getSettings } from "@/lib/settings";

import { absoluteUrl, siteConfig } from "@/lib/site";
import StudioShell from "../collection/StudioShell";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import BlogLightClient from "./BlogLightClient";
import type { BlogPost } from "@/lib/blog/types";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  const title = "3D Printing Blog | Flux3D";
  const description =
    "Read Flux3D guides on 3D printing, rapid prototyping, materials, design tips, and manufacturing workflows for India.";

  return {
    title,
    description,
    keywords: [
      "3D printing blog India",
      "custom 3D printing India",
      "rapid prototyping tips",
      "3D printing tutorials",
      "Flux3D blog",
      "additive manufacturing insights",
      "3D design tips",
      "FDM printing tips",
    ],
    alternates: {
      canonical: "/blog",
      types: {
        "application/rss+xml": "/rss.xml",
      },
    },
    openGraph: {
      title,
      description,
      url: absoluteUrl("/blog"),
      siteName: settings.businessName,
      images: [
        {
          url: absoluteUrl(siteConfig.ogImage),
          alt: `${settings.businessName} Blog`,
        },
      ],
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [absoluteUrl(siteConfig.ogImage)],
    },
  };
}

type BlogPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function BlogPage({ searchParams }: BlogPageProps) {
  let posts: BlogPost[] = [];
  let total = 0;
  const params = await searchParams;
  const pageParam = Array.isArray(params.page) ? params.page[0] : params.page;
  const page = Math.max(parseInt(pageParam || "1", 10) || 1, 1);
  const limit = 60;
  const offset = (page - 1) * limit;

  try {
    const supabase = createAdminSupabaseClient();
    const { data, error, count } = await supabase
      .from("blog_posts")
      .select(
        "id,title,slug,excerpt,meta_description,category,featured_image,featured_image_alt,published_at,created_at,tags,focus_keyword,reading_time_minutes,read_time",
        { count: "exact" },
      )
      .eq("status", "published")
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1)
      .returns<BlogPost[]>();

    if (!error && data) {
      posts = data;
      total = count || data.length;
    }
  } catch {
    // Silently fail - will show empty state
  }

  return (
    <StudioShell>
      <BlogLightClient
        posts={posts}
        page={page}
        totalPages={Math.max(1, Math.ceil(total / limit))}
      />
    </StudioShell>
  );
}
