import rss from "@astrojs/rss";
import type { ImageMetadata } from "astro";
import { getImage } from "astro:assets";
import MarkdownIt from "markdown-it";
import sanitizeHtml from "sanitize-html";
import { getWriting, type sections, type Writing } from "./writing";

const markdown = new MarkdownIt();
// A colocated image is a source asset, not a file served under /blog/<slug>/.
const images = import.meta.glob<ImageMetadata>("/src/content/blog/**/*.{avif,gif,jpeg,jpg,png,webp}", {
  import: "default",
});

async function feedImages({ filePath, rendered }: Writing, site: URL) {
  const paths = rendered?.metadata?.imagePaths;
  if (!filePath || !paths?.length) return;

  const source = new URL(filePath, site);
  const urls = new Map<string, string>();
  for (const path of paths) {
    const load = images[new URL(path, source).pathname];
    if (load) urls.set(path, (await getImage({ src: await load() })).src);
  }
  return urls;
}

export async function writingFeed(site: URL, section?: (typeof sections)[number]) {
  const entries = await getWriting();
  return rss({
    title: section ? `Nirjan's ${section}` : "Nirjan's Coding & Tech Blog",
    description: "Software development articles, short notes and learning references by Nirjan Khadka.",
    site: section ? new URL(`/${section}`, site) : site,
    trailingSlash: false,
    items: await Promise.all(entries
      .filter((entry) => !section || entry.collection === section)
      .map(async (entry) => {
        const { collection, id, data, body } = entry;
        // Blog links are also existing subscribers' GUIDs. Keep their final slash.
        const link = new URL(`/${collection}/${id}${collection === 'blog' ? '/' : ''}`, site).href;
        const localImages = await feedImages(entry, site);
        return {
          title: data.title,
          description: data.excerpt,
          link,
          pubDate: data.publishDate,
          categories: data.tags,
          author: "Nirjan Khadka",
          content: sanitizeHtml(markdown.render(body ?? ""), {
            allowedTags: [...sanitizeHtml.defaults.allowedTags, "img"],
            transformTags: {
              "*": (tagName, attribs) => {
                const attr = tagName === "img" ? "src" : "href";
                const value = tagName === "img" ? localImages?.get(attribs.src) ?? attribs.src : attribs.href;
                if (value && URL.canParse(value, link)) attribs[attr] = new URL(value, link).href;
                return { tagName, attribs };
              },
            },
          }),
        };
      })),
    customData: "<language>en-us</language>",
  });
}
