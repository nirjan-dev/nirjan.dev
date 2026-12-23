import { defineCollection, reference } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const text = z.string().trim().min(1);
const date = z.union([z.iso.date(), z.iso.datetime({ offset: true })])
  .transform((value) => new Date(value));

const source = z.url({ protocol: /^https?$/ }).optional();
const tags = z.array(z.string().regex(/^[a-z0-9][a-z0-9.+-]*$/))
  .refine((tags) => new Set(tags).size === tags.length, "Tags must be unique");

function writingCollection(section: "blog" | "notes" | "learning") {
  return defineCollection({
    loader: glob({
      base: `./src/content/${section}`,
      pattern: section === "blog" ? "**/*.{md,mdx}" : "**/*.md",
    }),
    schema: ({ image }) =>
      z.object({
        title: section === "notes" ? text.optional() : text,
        excerpt: section === "blog" ? text : text.optional(),
        showExcerpt: z.boolean().default(section !== "notes"),
        seoTitle: text.optional(),
        seoDescription: text.optional(),
        tags: section === "blog" ? tags : tags.default([]),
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
    featuredPosts: z.array(reference("blog")),
  }),
});

export const collections = {
  blog: writingCollection("blog"),
  notes: writingCollection("notes"),
  learning: writingCollection("learning"),
  courses,
  featured: featuredPosts,
};
