"use client";

import type { ThemeProviderProps } from "next-themes";

import { RouterProvider } from "@heroui/react";
import { ThemeProvider } from "next-themes";
import { useRouter } from "next/navigation";
import { Component, type ReactNode } from "react";

import { Toast } from "@/components/ui/toast";
import { basePathService } from "@/core/services/client/basePath.service";

// HeroUI's fully-controlled Modal (used without Modal.Trigger, see
// components/ui/modal.tsx) always wraps its children in react-aria's
// DialogTrigger, which logs this dev-only warning because no trigger
// button ever registers with it. It doesn't affect behavior, so it's
// filtered here instead of working around it with a fake trigger element.
const SUPPRESSED_WARNING =
  "A PressResponder was rendered without a pressable child.";

if (
  process.env.NODE_ENV !== "production" &&
  typeof window !== "undefined" &&
  !(console.warn as { __filtersReactAria?: boolean }).__filtersReactAria
) {
  const originalWarn = console.warn;
  const filteredWarn = (...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].startsWith(SUPPRESSED_WARNING)) {
      return;
    }
    originalWarn(...args);
  };

  (filteredWarn as { __filtersReactAria?: boolean }).__filtersReactAria = true;
  console.warn = filteredWarn;
}

/**
 * HeroUI links and buttons with an in-app href navigate through Next's router (no full page load),
 * and render their href with the base path. A function because useRouter is a hook.
 */
function HeroRouter({ children }: { children: ReactNode }) {
  const router = useRouter();
  const useHref = (href: string) => (href.startsWith("/") ? basePathService.withBasePath(href) : href);
  return <RouterProvider navigate={(href) => router.push(href)} useHref={useHref}>{children}</RouterProvider>;
}

export type ProvidersProps = {
  children: ReactNode;
  themeProps?: ThemeProviderProps;
};

export class Providers extends Component<ProvidersProps> {
  render() {
    const { children, themeProps } = this.props;

    return (
      <ThemeProvider {...themeProps}>
        <HeroRouter>
          {children}
          <Toast />
        </HeroRouter>
      </ThemeProvider>
    );
  }
}
