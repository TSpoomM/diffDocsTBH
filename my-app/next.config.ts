import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  basePath: process.env.NEXT_PUBLIC_BASE_PATH?.replace(/\/+$/, "") || undefined,
  allowedDevOrigins: ["10.3.8.126"],
  // The check list sits bottom-left, so keep the dev "N" badge out of its footer.
  devIndicators: { position: "bottom-right" },
  // There is no home page: the app opens on Compare. Temporary (307) so browsers don't cache it.
  // The customer rules page is gone (rules are now ticked per comparison): old bookmarks land on Compare.
  async redirects() {
    return [
      { source: "/", destination: "/compare", permanent: false },
      { source: "/customers", destination: "/compare", permanent: false },
    ];
  },
  experimental: {
    optimizePackageImports: ["@heroui/react", "react-aria-components", "lucide-react"],
  },
};

export default nextConfig;
