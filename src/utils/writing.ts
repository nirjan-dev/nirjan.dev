import { getCollection, type CollectionEntry } from "astro:content";
import type { SEOProps } from "astro-seo";
import { markdownText } from "./markdownText";

export const sections = ["blog", "notes", "learning"] as const;
export type Section = (typeof sections)[number];
export type Writing = CollectionEntry<Section> & {
  data: { title: string; excerpt: string };
  untitled: boolean;
  plainText?: string;
  courseTitle?: string;
};
export type Course = CollectionEntry<"courses"> & {
  lessons: Writing[];
  completedCount: number;
};

interface Library {
  writing: Writing[];
  courses: Course[];
}

export interface ArticleProps {
  post: Writing;
  related: Writing[];
  lesson?: {
    id: string;
    title: string;
    total: number;
    previous?: Writing;
    next?: Writing;
  };
}

export const sectionNames = { blog: "Blog", notes: "Notes", learning: "Learning" };

const noteDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

function preparePost(entry: CollectionEntry<Section>, course?: Course): Writing {
  const { data, collection, id, body } = entry;
  if (collection !== "blog" && !body?.trim()) {
    throw new Error(`${collection}/${id}: a note needs a Markdown body`);
  }
  const plainText = collection === "blog" ? undefined : markdownText(body);
  const title = data.title ?? `Note from ${noteDate.format(data.publishDate)}`;
  const summary = plainText && plainText.length > 160
    ? `${plainText.slice(0, 160).replace(/\s+\S*$/, "")}…`
    : plainText;
  return {
    ...entry, plainText, untitled: !data.title, courseTitle: course?.data.title,
    data: {
      ...data, title, excerpt: data.excerpt ?? (summary || title),
      showExcerpt: data.showExcerpt && Boolean(data.excerpt),
    },
  };
}

// Keep drafts out of every route, feed and search result, including lessons of private courses.
async function loadLibrary() {
  const [courseFiles, ...collections] = await Promise.all([
    getCollection("courses"),
    ...sections.map((section) => getCollection(section, ({ data }) => !data.isDraft)),
  ]);
  const catalog = new Map<string, Course>();
  for (const course of courseFiles) {
    catalog.set(course.id, { ...course, lessons: [], completedCount: 0 });
  }

  const writing: Writing[] = [];
  for (const entries of collections) {
    for (const entry of entries) {
      const { collection, id, data } = entry;
      if (collection === "learning" && (id === "courses" || id.startsWith("courses/"))) {
        throw new Error(`learning/${id}: courses is reserved for course overviews`);
      }
      const course = data.course ? catalog.get(data.course) : undefined;
      if (data.course && !course) throw new Error(`learning/${id}: unknown course "${data.course}"`);
      if (course?.data.isDraft) continue;
      const image = data.ogImage;
      if (image && (image.width < 1600 || image.format !== "png")) {
        throw new Error(`${collection}/${id}: Image must be at least 1600px wide and in PNG format`);
      }
      const post = preparePost(entry, course);
      if (course) {
        course.lessons.push(post);
        if (data.completed !== false) course.completedCount++;
      }
      writing.push(post);
    }
  }

  const courses = [...catalog.values()].filter(({ data }) => !data.isDraft);
  for (const course of courses) {
    // The schema requires a lesson number whenever a course is selected.
    course.lessons.sort((a, b) => a.data.order! - b.data.order!);
    for (const [index, { id, data }] of course.lessons.entries()) {
      if (data.order! > course.data.totalLessons || data.order === course.lessons[index - 1]?.data.order) {
        throw new Error(`learning/${id}: lesson ${data.order} must be unique within ${course.id} and between 1 and ${course.data.totalLessons}`);
      }
    }
  }
  courses.sort((a, b) => a.data.title.localeCompare(b.data.title));
  writing.sort((a, b) => b.data.publishDate.getTime() - a.data.publishDate.getTime() || a.id.localeCompare(b.id));
  return { writing, courses };
}

// A static build asks for the same public library on every route and feed.
let snapshot: Promise<Library> | undefined;
function library() {
  if (import.meta.env.DEV) return loadLibrary();
  return snapshot ??= loadLibrary();
}

export async function getWriting() {
  return (await library()).writing;
}

export async function getCourses() {
  return (await library()).courses;
}

export async function articlePaths(section: Section) {
  const { writing, courses } = await library();
  return writing.filter((post) => post.collection === section).map((post) => {
    const course = post.data.course ? courses.find(({ id }) => id === post.data.course) : undefined;
    const index = course?.lessons.indexOf(post) ?? -1;
    const lesson = course && {
      id: course.id, title: course.data.title, total: course.data.totalLessons,
      previous: course.lessons[index - 1], next: course.lessons[index + 1],
    };
    // Prefer shared topics, then the same section, then publication order.
    const matches: { other: Writing; score: number }[] = [];
    if (post.data.tags.length) {
      for (const other of writing) {
        if (other === post || other === lesson?.previous || other === lesson?.next) continue;
        let shared = 0;
        for (const tag of other.data.tags) if (post.data.tags.includes(tag)) shared++;
        if (shared) matches.push({ other, score: shared * 2 + Number(other.collection === section) });
      }
    }
    matches.sort((a, b) => b.score - a.score);
    const related = matches.slice(0, 3).map(({ other }) => other);
    return { params: { slug: post.id }, props: { post, related, lesson } satisfies ArticleProps };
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
