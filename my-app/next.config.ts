import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  basePath: process.env.NEXT_PUBLIC_BASE_PATH?.replace(/\/+$/, "") || undefined,
  allowedDevOrigins: ["10.3.8.126"],
  experimental: {
    optimizePackageImports: ["@heroui/react", "react-aria-components", "lucide-react"],
  },
};

export default nextConfig;
