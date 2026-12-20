import type { APIRoute } from "astro";
import { getWriting, sections } from "~/utils/writing";

export const GET: APIRoute = async ({ site }) => {
  const entries = await getWriting();
  const urls = new Map<string, string>();
  for (const section of sections) {
    for (const { collection, id, data } of entries) {
      if (collection !== section) continue;
      const modified = (data.updateDate ?? data.publishDate).toISOString();
      const index = `/${collection}`;
      if (modified > (urls.get(index) ?? "")) urls.set(index, modified);
      urls.set(`${index}/${id}`, modified);
    }
  }
  const items = Array.from(urls, ([path, modified]) =>
    `<url><loc>${new URL(path, site).href.replaceAll("&", "&amp;")}</loc><lastmod>${modified}</lastmod></url>`
  );
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${items.join("\n")}</urlset>`, {
    headers: { "Content-Type": "application/xml" },
  });
};
