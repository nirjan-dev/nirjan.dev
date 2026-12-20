import { defineCollection, reference } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const text = z.string().trim().min(1);
const date = z.union([z.iso.date(), z.iso.datetime({ offset: true })])
  .transform((value) => new Date(value));

function writingCollection(section: string) {
  return defineCollection({
    loader: glob({
      base: `./src/content/${section}`,
      pattern: section === "blog" ? "**/*.{md,mdx}" : "**/*.md",
    }),
    schema: ({ image }) =>
      z.object({
        title: text,
        excerpt: text,
        showExcerpt: z.boolean().default(true),
        seoTitle: text.optional(),
        seoDescription: text.optional(),
        tags: z.array(z.string().regex(/^[a-z0-9][a-z0-9.+-]*$/))
          .refine((tags) => new Set(tags).size === tags.length, "Tags must be unique"),
        source: z.url({ protocol: /^https?$/ }).optional(),
        series: text.optional(),
        image: z.object({ src: text, alt: z.string() }).optional(),
        ogImage: image().optional(),
        isDraft: z.boolean().optional(),
        publishDate: date,
        updateDate: date.optional(),
      }).refine(({ publishDate, updateDate }) => !updateDate || updateDate >= publishDate, {
        path: ["updateDate"],
        message: "Update date cannot precede publication",
      }),
  });
}

const featuredPosts = defineCollection({
  loader: glob({ base: "./src/content/featured", pattern: "**/*.{md,mdx}" }),
  schema: z.object({
    featuredPosts: z.array(reference("blog")),
  }),
});

export const collections = {
  blog: writingCollection("blog"),
  notes: writingCollection("notes"),
  learning: writingCollection("learning"),
  featured: featuredPosts,
};
