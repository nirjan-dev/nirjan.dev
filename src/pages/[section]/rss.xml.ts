import type { APIRoute } from "astro";
import { writingFeed } from "~/utils/feed";
import { sections } from "~/utils/writing";

export function getStaticPaths() {
  return sections.map((section) => ({ params: { section }, props: { section } }));
}

export const GET: APIRoute<{ section: (typeof sections)[number] }> = ({ site, props }) =>
  writingFeed(site!, props.section);
