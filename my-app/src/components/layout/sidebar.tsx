"use client";

import { Component } from "react";
import Image from "next/image";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";

import { ThemeSwitch } from "@/src/components/layout/themeSwitch";
import { siteConfig } from "@/src/config/site";
import { useLanguagePreference } from "@/src/hooks/language";
import {
  navGroupLabels,
  navIcons,
  navLabels,
  type LanguageMode,
} from "@/src/lib/navigation";
import type { MenuItem } from "@/src/core/models/siteConfig.model";

type SidebarProps = {
  language: LanguageMode;
  pathname: string;
  setLanguage: (language: LanguageMode) => void;
};

type SidebarState = {
  isCollapsed: boolean;
  isMobileOpen: boolean;
};

const collapsedStorageKey = "compile-docs-sidebar-collapsed";
const navGroups = ["main", "tools"] as const;

class SidebarComponent extends Component<SidebarProps, SidebarState> {
  state: SidebarState = {
    isCollapsed: false,
    isMobileOpen: false,
  };

  componentDidMount() {
    try {
      if (window.localStorage.getItem(collapsedStorageKey) === "1") {
        this.setState({ isCollapsed: true });
      }
    } catch {
      // Storage can be unavailable (private mode); default to expanded.
    }
  }

  componentDidUpdate(prevProps: SidebarProps) {
    if (prevProps.pathname !== this.props.pathname && this.state.isMobileOpen) {
      this.setState({ isMobileOpen: false });
    }
  }

  private toggleCollapsed = () => {
    this.setState(
      (state) => ({ isCollapsed: !state.isCollapsed }),
      () => {
        try {
          window.localStorage.setItem(
            collapsedStorageKey,
            this.state.isCollapsed ? "1" : "0",
          );
        } catch {
          // Ignore storage failures; the toggle still works for this visit.
        }
      },
    );
  };

  private openMobile = () => {
    this.setState({ isMobileOpen: true });
  };

  private closeMobile = () => {
    this.setState({ isMobileOpen: false });
  };

  private isActive(href: string) {
    return (
      this.props.pathname === href ||
      this.props.pathname.startsWith(`${href}/`)
    );
  }

  private getNavLabel(item: MenuItem) {
    return navLabels[item.href]?.[this.props.language] ?? item.label;
  }

  private renderBrand(isCollapsed: boolean) {
    return (
      <NextLink
        className="flex min-w-0 items-center gap-3 rounded-xl text-[var(--sidebar-foreground)] no-underline"
        href="/"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/95 p-1">
          <Image
            alt={`${siteConfig.name} logo`}
            className="h-8 w-8 object-contain"
            height={100}
            priority
            src="/Logo.png"
            width={100}
          />
        </span>
        {isCollapsed ? null : (
          <span className="min-w-0">
            <span className="block truncate text-lg font-extrabold leading-tight">
              {siteConfig.name}
            </span>
            <span className="block truncate text-xs text-[var(--sidebar-muted)]">
              Document Comparison
            </span>
          </span>
        )}
      </NextLink>
    );
  }

  private renderNav(isCollapsed: boolean) {
    const { language } = this.props;

    return (
      <nav aria-label="เมนูหลัก" className="flex flex-col gap-5">
        {navGroups.map((group) => {
          const items = siteConfig.navItems.filter(
            (item: MenuItem) => (item.group ?? "main") === group,
          );

          if (items.length === 0) {
            return null;
          }

          return (
            <div key={group} className="flex flex-col gap-1">
              {isCollapsed ? (
                <span className="mx-auto mb-1 h-px w-8 bg-[var(--sidebar-border)]" />
              ) : (
                <p className="px-3 pb-1 text-xs font-semibold text-[var(--sidebar-muted)]">
                  {navGroupLabels[group]?.[language] ?? group}
                </p>
              )}
              <ul className="flex flex-col gap-1">
                {items.map((item: MenuItem) => {
                  const Icon = navIcons[item.href as keyof typeof navIcons];
                  const isActive = this.isActive(item.href);
                  const label = this.getNavLabel(item);

                  return (
                    <li key={item.href}>
                      <NextLink
                        aria-current={isActive ? "page" : undefined}
                        className={clsx(
                          "group flex h-11 items-center gap-3 rounded-xl text-sm font-semibold transition-colors",
                          isCollapsed ? "justify-center px-0" : "px-3",
                          isActive
                            ? "bg-[var(--sidebar-active)] text-[var(--sidebar-active-foreground)] shadow-sm"
                            : "text-[var(--sidebar-foreground)]/85 hover:bg-[var(--sidebar-hover)] hover:text-[var(--sidebar-foreground)]",
                        )}
                        href={item.href}
                        title={isCollapsed ? label : undefined}
                        onClick={this.closeMobile}
                      >
                        {Icon ? (
                          <Icon
                            className="shrink-0"
                            size={19}
                            strokeWidth={2.2}
                          />
                        ) : null}
                        {isCollapsed ? null : (
                          <span className="truncate">{label}</span>
                        )}
                      </NextLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
    );
  }

  private renderLanguageSwitch(isCollapsed: boolean) {
    const { language, setLanguage } = this.props;
    const options = [
      { key: "th" as const, label: "ไทย" },
      { key: "en" as const, label: "EN" },
    ];

    if (isCollapsed) {
      const next = language === "th" ? "en" : "th";

      return (
        <button
          aria-label="Switch language"
          className="grid size-10 place-items-center rounded-xl text-xs font-bold text-[var(--sidebar-foreground)] hover:bg-[var(--sidebar-hover)]"
          type="button"
          onClick={() => setLanguage(next)}
        >
          {language === "th" ? "ไทย" : "EN"}
        </button>
      );
    }

    return (
      <div
        aria-label="Language mode"
        className="inline-flex h-10 flex-1 items-center gap-1 rounded-xl bg-[var(--sidebar-hover)] p-1"
        role="group"
      >
        {options.map((option) => {
          const isActive = language === option.key;

          return (
            <button
              key={option.key}
              aria-pressed={isActive}
              className={clsx(
                "h-8 flex-1 rounded-lg text-xs font-bold transition-colors",
                isActive
                  ? "bg-[var(--sidebar-active)] text-[var(--sidebar-active-foreground)]"
                  : "text-[var(--sidebar-muted)] hover:text-[var(--sidebar-foreground)]",
              )}
              type="button"
              onClick={() => setLanguage(option.key)}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    );
  }

  // Language, theme and collapse controls sit right under the brand so they
  // are always in view without scrolling to the bottom of the sidebar.
  private renderControls(isCollapsed: boolean, showCollapseToggle: boolean) {
    return (
      <div
        className={clsx(
          "flex gap-2 border-b border-[var(--sidebar-border)] pb-4",
          isCollapsed ? "flex-col items-center" : "items-center",
        )}
      >
        {this.renderLanguageSwitch(isCollapsed)}
        <ThemeSwitch
          className="size-10 rounded-xl text-[var(--sidebar-foreground)] hover:bg-[var(--sidebar-hover)]"
          size={19}
        />
        {showCollapseToggle ? (
          <button
            aria-label={isCollapsed ? "ขยายเมนู" : "ย่อเมนู"}
            className="grid size-10 place-items-center rounded-xl text-[var(--sidebar-foreground)] hover:bg-[var(--sidebar-hover)]"
            type="button"
            onClick={this.toggleCollapsed}
          >
            {isCollapsed ? (
              <PanelLeftOpen size={19} />
            ) : (
              <PanelLeftClose size={19} />
            )}
          </button>
        ) : null}
      </div>
    );
  }

  render() {
    const { isCollapsed, isMobileOpen } = this.state;

    return (
      <>
        {/* Desktop: fixed vertical sidebar */}
        <aside
          className={clsx(
            "sticky top-0 z-40 hidden h-screen shrink-0 flex-col gap-6 overflow-y-auto bg-[var(--sidebar)] py-5 transition-[width] duration-200 lg:flex",
            isCollapsed ? "w-[76px] px-3" : "w-64 px-4",
          )}
        >
          {this.renderBrand(isCollapsed)}
          {this.renderControls(isCollapsed, true)}
          <div className="flex-1">{this.renderNav(isCollapsed)}</div>
        </aside>

        {/* Mobile: top bar + slide-in drawer */}
        <header className="sticky top-0 z-40 flex h-14 items-center justify-between bg-[var(--sidebar)] px-4 lg:hidden">
          {this.renderBrand(false)}
          <button
            aria-expanded={isMobileOpen}
            aria-label="เปิดเมนู"
            className="grid size-10 place-items-center rounded-xl text-[var(--sidebar-foreground)] hover:bg-[var(--sidebar-hover)]"
            type="button"
            onClick={this.openMobile}
          >
            <Menu size={22} />
          </button>
        </header>

        {isMobileOpen ? (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button
              aria-label="ปิดเมนู"
              className="absolute inset-0 bg-black/45"
              type="button"
              onClick={this.closeMobile}
            />
            <aside className="relative flex h-full w-72 max-w-[85vw] flex-col gap-6 overflow-y-auto bg-[var(--sidebar)] px-4 py-5 shadow-2xl">
              <div className="flex items-center justify-between gap-2">
                {this.renderBrand(false)}
                <button
                  aria-label="ปิดเมนู"
                  className="grid size-10 shrink-0 place-items-center rounded-xl text-[var(--sidebar-foreground)] hover:bg-[var(--sidebar-hover)]"
                  type="button"
                  onClick={this.closeMobile}
                >
                  <X size={20} />
                </button>
              </div>
              {this.renderControls(false, false)}
              <div className="flex-1">{this.renderNav(false)}</div>
            </aside>
          </div>
        ) : null}
      </>
    );
  }
}

export function Sidebar() {
  const pathname = usePathname();
  const { language, setLanguage } = useLanguagePreference();

  return (
    <SidebarComponent
      language={language}
      pathname={pathname}
      setLanguage={setLanguage}
    />
  );
}
