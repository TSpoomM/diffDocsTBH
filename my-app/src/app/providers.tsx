"use client";

import type { ThemeProviderProps } from "next-themes";

import { ThemeProvider } from "next-themes";
import { Component, type ReactNode } from "react";

import { Toast } from "@/components/ui";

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
