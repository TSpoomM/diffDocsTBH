"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { Boxes, FlaskConical, GitCompareArrows, LayoutTemplate, LogOut, ShieldCheck, type LucideIcon } from "lucide-react";
import { Component } from "react";

import { siteConfig, type NavItem } from "@/config/site";
import { Button, Link, Toast } from "@/components/ui";
import { basePathService } from "@/core/services/client/basePath.service";
import { sessionApiService } from "@/core/services/client/session-api.service";

type NavbarProps = {
  pathname: string;
};

type NavbarState = {
  isMenuOpen: boolean;
  isSigningOut: boolean;
  /** The signed-in person's role, which decides the admin-only items; null until read. */
  role: string | null;
};

const RANK: Record<string, number> = { admin: 1, super_admin: 2 };

const ICONS: Record<string, LucideIcon> = {
  "/compare": GitCompareArrows,
  "/forms": LayoutTemplate,
  "/samples": FlaskConical,
  "/sandbox": Boxes,
  "/admins": ShieldCheck,
};

class NavbarBase extends Component<NavbarProps, NavbarState> {
  state: NavbarState = {
    isMenuOpen: false,
    isSigningOut: false,
    role: null,
  };

  componentDidMount() {
    sessionApiService.getSession()
      .then(session => this.setState({ role: session.user?.role ?? null }))
      .catch(() => undefined);
  }

  private visibleItems() {
    const rank = RANK[this.state.role ?? ""] ?? 0;
    return siteConfig.navItems.filter((item: NavItem) => !item.role || rank >= RANK[item.role]);
  }

  private toggleMenu = () => {
    this.setState(({ isMenuOpen }) => ({ isMenuOpen: !isMenuOpen }));
  };

  private closeMenu = () => this.setState({ isMenuOpen: false });

  private signOut = async () => {
    if (this.state.isSigningOut) return;
    this.setState({ isSigningOut: true });
    try {
      await sessionApiService.logout();
      window.location.assign(basePathService.withBasePath("/login"));
    } catch {
      this.setState({ isSigningOut: false });
      Toast.danger("ออกจากระบบไม่สำเร็จ กรุณาลองอีกครั้ง");
    }
  };

  private isActive(item: NavItem) {
    const { pathname } = this.props;

    if (item.href === "/") {
      return pathname === "/";
    }

    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  }

  private renderItem(item: NavItem, isMobile = false) {
    const isActive = !item.isExternal && this.isActive(item);
    const Icon = ICONS[item.href];
    const className = `relative flex items-center gap-2 rounded-xl px-4 py-2 text-[0.9375rem] font-medium no-underline transition-all duration-200 ${
      isMobile ? "w-full" : ""
    } ${
      isActive
        ? "bg-[image:var(--accent-gradient)] text-white shadow-[var(--accent-glow)]"
        : "text-muted hover:bg-accent-soft hover:text-accent-soft-foreground"
    }`;

    return (
      <Link
        aria-current={isActive ? "page" : undefined}
        className={className}
        href={item.href}
        isExternal={item.isExternal}
        onPress={this.closeMenu}
      >
        {Icon ? <Icon aria-hidden="true" size={17} strokeWidth={2.1} /> : null}
        {item.label}
      </Link>
    );
  }

  render() {
    const { isMenuOpen, isSigningOut } = this.state;
    const items = this.visibleItems();
    return (
      // The bar is exactly var(--nav-h) tall at every width: full-height pages size themselves to 100dvh - var(--nav-h),
      // and a bar that grew by even a pixel gave the page a scrollbar that came and went, resizing the PDFs.
      <nav className="sticky top-0 z-40 h-[var(--nav-h)] bg-background/60 px-3 py-2.5 backdrop-blur-xl sm:px-5">
        <div className="relative mx-auto grid h-full max-w-7xl grid-cols-[1fr_auto] items-center gap-4 rounded-2xl border border-separator/80 bg-surface/80 px-3 shadow-[0_1px_2px_rgb(6_78_59/0.05),0_12px_32px_-16px_rgb(6_78_59/0.25)] backdrop-blur-xl lg:grid-cols-[1fr_auto_1fr] lg:px-4">
          {/* A green hairline along the bar's top edge. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-10 -top-px h-px bg-gradient-to-r from-transparent via-accent/60 to-transparent"
          />

          <Link
            className="group flex min-w-0 items-center gap-3 justify-self-start no-underline"
            href="/compare"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface shadow-[0_4px_12px_-4px_rgb(6_78_59/0.35)] ring-1 ring-accent/20 transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-6">
              <Image
                priority
                alt="TBH"
                className="size-7 object-contain"
                height={44}
                src={basePathService.withBasePath("/Logo.png")}
                width={44}
              />
            </span>
            <span className="grid leading-tight">
              <span className="text-gradient text-lg font-bold tracking-tight">{siteConfig.name}</span>
              <span className="hidden text-[0.6875rem] font-medium uppercase tracking-[0.12em] text-muted sm:block">
                Document Compare
              </span>
            </span>
          </Link>

          <div className="hidden items-center gap-1 rounded-2xl bg-surface-secondary/80 p-1.5 ring-1 ring-separator/80 lg:flex">
            {items.map((item) => (
              <span key={item.href}>{this.renderItem(item)}</span>
            ))}
          </div>

          <div className="flex items-center justify-self-end">
            <Button
              className="hidden !h-10 !rounded-xl px-4 text-sm text-muted ring-1 ring-separator hover:bg-danger-soft hover:text-danger hover:ring-danger/25 lg:inline-flex"
              isDisabled={isSigningOut}
              variant="ghost"
              onPress={this.signOut}
            >
              <LogOut aria-hidden="true" size={16} />
              {isSigningOut ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}
            </Button>

            <Button
              isIconOnly
              variant="ghost"
              aria-expanded={isMenuOpen}
              aria-label={isMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              className="relative size-10 min-w-0 !rounded-xl p-0 text-foreground ring-1 ring-separator lg:hidden"
              type="button"
              onPress={this.toggleMenu}
            >
              <span
                className={`absolute left-2.5 top-3.5 h-0.5 w-5 rounded-full bg-current transition-transform ${isMenuOpen ? "translate-y-1.5 rotate-45" : ""}`}
              />
              <span
                className={`absolute left-2.5 top-5 h-0.5 w-5 rounded-full bg-current transition-opacity ${isMenuOpen ? "opacity-0" : ""}`}
              />
              <span
                className={`absolute left-2.5 top-6.5 h-0.5 w-5 rounded-full bg-current transition-transform ${isMenuOpen ? "-translate-y-1.5 -rotate-45" : ""}`}
              />
            </Button>
          </div>

          {/* Small screens: a floating card under the bar, so opening it never changes the bar's height. */}
          {isMenuOpen ? (
            <div className="animate-fade-up absolute inset-x-0 top-full mt-2 rounded-2xl border border-separator bg-surface/95 p-2 shadow-[var(--overlay-shadow)] backdrop-blur-xl lg:hidden">
              <div className="flex flex-col gap-1">
                {items.map((item) => (
                  <span key={item.href}>{this.renderItem(item, true)}</span>
                ))}
                <div className="my-1 h-px bg-separator" />
                <Button
                  className="!h-10 w-full justify-start !rounded-xl px-4 text-muted hover:bg-danger-soft hover:text-danger"
                  isDisabled={isSigningOut}
                  variant="ghost"
                  onPress={this.signOut}
                >
                  <LogOut aria-hidden="true" size={16} />
                  {isSigningOut ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </nav>
    );
  }
}

export function Navbar() {
  const pathname = usePathname();

  if (pathname === "/login") return null;
  return <NavbarBase pathname={pathname} />;
}
