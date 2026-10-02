"use client";

import type { ThemeProviderProps } from "next-themes";

import { ThemeProvider } from "next-themes";
import { Component, type ReactNode } from "react";

import { Toast } from "@/components/ui/toast";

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

export type ProvidersProps = {
  children: ReactNode;
  themeProps?: ThemeProviderProps;
};

export class Providers extends Component<ProvidersProps> {
  render() {
    const { children, themeProps } = this.props;

    return (
      <ThemeProvider {...themeProps}>
        {children}
        <Toast />
      </ThemeProvider>
    );
  }
}
