import "@/src/styles/globals.css";
import { Metadata, Viewport } from "next";
import clsx from "clsx";

import { Providers } from "./providers";

import { siteConfig } from "@/src/config/site";
import { fontVariables } from "@/src/config/fonts";
import { Sidebar } from "@/src/components/layout/sidebar";
import { SelectScrollLockGuard } from "@/src/components/ui/selectScrollLockGuard";
import { Toast } from "@/src/components/ui/toast";

export const metadata: Metadata = {
  title: {
    default: siteConfig.name,
    template: `%s - ${siteConfig.name}`,
  },
  description: siteConfig.description,
  icons: {
    icon: "/favicon.ico",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "white" },
    { media: "(prefers-color-scheme: dark)", color: "black" },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html suppressHydrationWarning className={fontVariables} lang="en">
      <head />
      <body
        className={clsx(
          "min-h-screen text-foreground bg-background font-sans antialiased",
        )}
      >
        <Providers themeProps={{ attribute: "class", defaultTheme: "light" }}>
          <div className="relative flex min-h-screen flex-col lg:flex-row">
            <SelectScrollLockGuard />
            <Sidebar />
            <main className="flex min-w-0 flex-1">
              <div className="mx-auto flex w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
                {children}
              </div>
            </main>
          </div>
          {/* Outside the flex row so popovers are not laid out as a zero-width column. */}
          <div id="app-popover-root" className="relative z-50" />
          <Toast />
        </Providers>
      </body>
    </html>
  );
}
