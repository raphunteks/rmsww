import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

/** Hanya halaman depan yang publik dan layak diindeks. Panel berada di balik login. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${env.appUrl}/`, lastModified: new Date("2026-12-25"), changeFrequency: "monthly", priority: 1 }];
}
