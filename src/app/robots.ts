import type { MetadataRoute } from "next";
import { site } from "@/config/site";

/** Pages that are personal, or mean nothing without an account, stay out of search results. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/auth/", "/dashboard", "/analytics", "/profile", "/settings", "/live/", "/reset-password", "/offline"] },
    sitemap: `${site.url}/sitemap.xml`,
  };
}
