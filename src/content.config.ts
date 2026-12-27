import { existsSync } from "node:fs";
import { defineCollection } from "astro:content";
import { glob, type Loader } from "astro/loaders";
import { z } from "astro/zod";

const text = z.string().trim().min(1);
const date = z.union([z.iso.date(), z.iso.datetime({ offset: true })])
  .transform((value) => new Date(value));

const source = z.url({ protocol: /^https?$/ }).optional();
const tags = z.array(z.string().regex(/^[a-z0-9][a-z0-9.+-]*$/))
  .refine((tags) => new Set(tags).size === tags.length, "Tags must be unique");

const blogFiles = glob({ base: "./src/content/blog", pattern: "**/*.{md,mdx}" });
const blogLoader: Loader = {
  name: "blog",
  load(context) {
    const { store, config } = context;
    return blogFiles.load({
      ...context,
      store: {
        ...store,
        // Astro loads files concurrently. Check at write time, before a new
        // slug.md can replace slug/index.mdx or vice versa. Allow renames.
        set(entry) {
          const previous = store.get(entry.id)?.filePath;
          if (previous && previous !== entry.filePath && existsSync(new URL(previous, config.root))) {
            throw new Error(`Duplicate /blog/${entry.id}: ${previous} and ${entry.filePath}`);
          }
          return store.set(entry);
        },
      },
    });
  },
};

function writingCollection(section: "blog" | "notes" | "learning") {
  return defineCollection({
    loader: section === "blog" ? blogLoader : glob({ base: `./src/content/${section}`, pattern: "**/*.md" }),
    schema: ({ image }) =>
      z.object({
        title: section === "notes" ? text.optional() : text,
        excerpt: text.optional(),
        showExcerpt: z.boolean().default(section !== "notes"),
        seoTitle: text.optional(),
        seoDescription: text.optional(),
        tags: tags.default([]),
        source,
        course: text.optional(),
        order: z.int().positive().optional(),
        completed: z.boolean().optional(),
        series: text.optional(),
        image: z.object({ src: text, alt: z.string() }).optional(),
        ogImage: image().optional(),
        isDraft: z.boolean().optional(),
        publishDate: date,
        updateDate: date.optional(),
      }).refine(({ course }) => !course || section === "learning", {
        message: "Only learning notes can belong to a course",
      }).refine(({ course, order }) => Boolean(course) === Boolean(order), {
        message: "Choose a course and lesson number together, or leave both blank",
      }).refine(({ publishDate, updateDate }) => !updateDate || updateDate >= publishDate, {
        path: ["updateDate"],
        message: "Update date cannot precede publication",
      }),
  });
}

const courses = defineCollection({
  loader: glob({ base: "./src/content/courses", pattern: "*.md" }),
  schema: z.object({
    title: text,
    provider: text.optional(),
    instructor: text.optional(),
    source,
    totalLessons: z.int().positive(),
    isDraft: z.boolean().optional(),
  }),
});

const featuredPosts = defineCollection({
  loader: glob({ base: "./src/content/featured", pattern: "**/*.{md,mdx}" }),
  schema: z.object({
    featuredPosts: z.array(text),
  }),
});

export const collections = {
  blog: writingCollection("blog"),
  notes: writingCollection("notes"),
  learning: writingCollection("learning"),
  courses,
  featured: featuredPosts,
};
