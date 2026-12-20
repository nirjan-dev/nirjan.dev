import type { APIRoute } from "astro";
import { writingFeed } from "~/utils/feed";

export const GET: APIRoute = ({ site }) => writingFeed(site!);
