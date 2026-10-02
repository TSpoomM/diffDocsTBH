import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["10.3.8.126"],
  experimental: {
    optimizePackageImports: ["@heroui/react", "react-aria-components", "lucide-react"],
  },
};

export default nextConfig;
