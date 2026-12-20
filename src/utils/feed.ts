import rss from "@astrojs/rss";
import MarkdownIt from "markdown-it";
import sanitizeHtml from "sanitize-html";
import { getWriting, type sections } from "./writing";

const markdown = new MarkdownIt();

export async function writingFeed(site: URL, section?: (typeof sections)[number]) {
  const entries = await getWriting();
  return rss({
    title: section ? `Nirjan's ${section}` : "Nirjan's Coding & Tech Blog",
    description: "Software development articles, short notes and learning references by Nirjan Khadka.",
    site: section ? new URL(`/${section}`, site) : site,
    trailingSlash: false,
    items: entries
      .filter((entry) => !section || entry.collection === section)
      .map(({ collection, id, data, body }) => {
        // Blog links are also existing subscribers' GUIDs. Keep their final slash.
        const link = new URL(`/${collection}/${id}${collection === 'blog' ? '/' : ''}`, site).href;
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
                const value = attribs[attr];
                if (value && URL.canParse(value, link)) attribs[attr] = new URL(value, link).href;
                return { tagName, attribs };
              },
            },
          }),
        };
      }),
    customData: "<language>en-us</language>",
  });
}
