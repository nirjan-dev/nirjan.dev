import { getCollection, type CollectionEntry } from "astro:content";
import type { SEOProps } from "astro-seo";

export const sections = ["blog", "notes", "learning"] as const;
export type Section = (typeof sections)[number];
export type Writing = CollectionEntry<Section>;

export const sectionNames = { blog: "Blog", notes: "Notes", learning: "Learning" };

// A static build asks for the same sorted public entries on every route and feed.
let snapshot: Promise<Writing[]> | undefined;
export function getWriting(): Promise<Writing[]> {
  if (import.meta.env.DEV) return loadWriting();
  return snapshot ??= loadWriting();
}

async function loadWriting(): Promise<Writing[]> {
  const collections = await Promise.all(sections.map((section) =>
    getCollection(section, ({ id, data }) => {
      // Astro resolves image metadata after schema validation, including for drafts.
      const image = data.ogImage;
      if (image && (image.width < 1600 || image.format !== "png")) {
        throw new Error(`${section}/${id}: Image must be at least 1600px wide and in PNG format`);
      }
      return !data.isDraft;
    })
  ));
  return collections.flat().sort((a, b) => b.data.publishDate.getTime() - a.data.publishDate.getTime());
}

export async function articlePaths(section: Section) {
  const writing = await getWriting();
  return writing.filter((post) => post.collection === section).map((post) => {
    const related: Writing[] = [];
    for (const other of writing) {
      if (other !== post && other.data.tags.some((tag) => post.data.tags.includes(tag))) {
        related.push(other);
        if (related.length === 3) break;
      }
    }
    return { params: { slug: post.id }, props: { post, related } };
  });
}

export async function tagPaths(section: Section) {
  const groups = new Map<string, Writing[]>();
  for (const post of await getWriting()) {
    if (post.collection !== section) continue;
    for (const tag of post.data.tags) {
      const group = groups.get(tag);
      if (group) group.push(post);
      else groups.set(tag, [post]);
    }
  }
  return Array.from(groups, ([tag, posts]) => ({ params: { tag }, props: { tag, posts } }));
}

export function writingSEO(path: string, title: string, description: string, post?: Writing) {
  const canonical = new URL(path, "https://nirjan.dev").href;
  const image = new URL(post?.data.ogImage?.src ?? "/images/site-og.png", canonical).href;
  return {
    title,
    description,
    canonical,
    openGraph: {
      basic: { title, type: post ? "article" : "website", image, url: canonical },
      optional: { description },
      article: post && {
        publishedTime: post.data.publishDate.toISOString(),
        modifiedTime: post.data.updateDate?.toISOString(),
        section: sectionNames[post.collection],
        tags: post.data.tags,
      },
    },
    twitter: { card: "summary_large_image", title, description, image },
  } satisfies SEOProps;
}
