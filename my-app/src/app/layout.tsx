import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { Providers } from "@/app/providers";
import { Navbar } from "@/components/layout/navbar";
import { SessionActivity } from "@/components/layout/sessionActivity";
import { basePathService } from "@/core/services/client/basePath.service";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: {
    default: "Diff Docs",
    template: "%s | Diff Docs",
  },
  description: "Diff Docs application",
  icons: { icon: basePathService.withBasePath("/Logo.png") },
};

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f9f5" },
    { media: "(prefers-color-scheme: dark)", color: "#050f0a" },
  ],
};

// App Router layouts are server entry points; keeping this adapter functional
// preserves metadata and Server Component support. Application UI uses classes.
export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html suppressHydrationWarning lang="th">
      <body className="min-h-screen bg-background text-foreground antialiased">
        <Providers
          themeProps={{
            attribute: "class",
            defaultTheme: "light",
            enableSystem: false,
          }}
        >
          <Navbar />
          <SessionActivity />
          <main className="min-h-[calc(100vh-var(--nav-h))]">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
