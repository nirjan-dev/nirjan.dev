import { defineCollection, reference } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const blogCollection = defineCollection({
  loader: glob({ base: "./src/content/blog", pattern: "**/*.{md,mdx}" }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      seoTitle: z.string().optional(),
      seoDescription: z.string().optional(),
      tags: z.array(
        z.enum([
          "accessibility",
          "css",
          "ux",
          "javascript",
          "debugging",
          "node.js",
          "review",
          "learning",
          "management",
          "design",
          "performance",
          "devtools",
          "migration",
          "android",
          "capacitor",
          "mobile-development",
          "html",
          "career",
        ])
      ),
      image: z
        .object({
          src: z.string(),
          alt: z.string(),
        })
        .optional(),
      ogImage: image(),
      isDraft: z.boolean().optional(),
      publishDate: z.string().transform((val) => new Date(val)),
      updateDate: z
        .string()
        .transform((val) => new Date(val))
        .optional(),
      excerpt: z.string(),
    }),
});

const featuredPosts = defineCollection({
  loader: glob({ base: "./src/content/featured", pattern: "**/*.{md,mdx}" }),
  schema: z.object({
    featuredPosts: z.array(reference("blog")),
  }),
});

//  Export a single `collections` object to register your collection(s)
//    This key should match your collection directory name in "src/content"
export const collections = {
  blog: blogCollection,
  featured: featuredPosts,
};
