import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Register Referral",
    short_name: "RMS",
    description: "Panel internal pencatatan data member referral.",
    start_url: "/login",
    display: "standalone",
    background_color: "#eef1f4",
    theme_color: "#1d4e89",
    lang: "id",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
