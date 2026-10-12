import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { Providers } from "@/app/providers";
import { Navbar } from "@/components/layout/navbar";
import { SessionActivity } from "@/components/layout/sessionActivity";
import { basePathService } from "@/core/services/client/basePath.service";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: {
    default: "Compile Docs",
    template: "%s | Compile Docs",
  },
  description: "Compile Docs application",
  icons: { icon: basePathService.withBasePath("/Logo.png") },
};

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7faf8" },
    { media: "(prefers-color-scheme: dark)", color: "#071512" },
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
          <main className="min-h-[calc(100vh-4rem)]">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
