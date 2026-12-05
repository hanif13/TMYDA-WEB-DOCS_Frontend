import type { MetadataRoute } from "next";

// Web app manifest: "Add to Home Screen" opens the portal full screen like an app
// (no address bar or browser buttons). Served at /manifest.webmanifest.
export default function manifest(): MetadataRoute.Manifest {
    return {
        name: "Fityatulhaq Management",
        short_name: "Fityatulhaq",
        description: "ระบบบริหารจัดการเอกสาร โครงการ และสมาชิกของฟิตยะตุลฮัก",
        id: "/",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: "#0f172a",
        theme_color: "#f9fafb",
        lang: "th",
        icons: [
            { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
            { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        ],
    };
}
