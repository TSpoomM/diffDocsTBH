"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import { Component } from "react";

import { siteConfig, type NavItem } from "@/config/site";
import { Button, Link, Separator, Toast } from "@/components/ui";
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

  private renderItem(item: NavItem) {
    const isActive = !item.isExternal && this.isActive(item);
    const className = `rounded-md px-2.5 py-1.5 text-sm font-medium no-underline transition-colors ${
      isActive
        ? "bg-default text-foreground"
        : "text-muted hover:bg-default/60 hover:text-foreground"
    }`;

    return (
      <Link
        aria-current={isActive ? "page" : undefined}
        className={className}
        href={item.href}
        isExternal={item.isExternal}
        onPress={this.closeMenu}
      >
        {item.label}
      </Link>
    );
  }

  render() {
    const { isMenuOpen, isSigningOut } = this.state;
    return (
      // The bar and its bottom border make 3.5rem together: pages size themselves to 100dvh - 3.5rem, and one pixel
      // more gave the whole page a scrollbar that came and went, resizing the PDFs back and forth.
      <nav className="sticky top-0 z-40 border-b border-separator bg-surface/80 backdrop-blur-md backdrop-saturate-150">
        <div className="mx-auto flex h-[calc(3.5rem-1px)] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-5">
            <Link
              className="flex shrink-0 items-center gap-2.5 text-[0.9375rem] font-semibold tracking-tight text-foreground no-underline"
              href="/compare"
            >
              <Image
                priority
                alt="TBH"
                className="size-7 object-contain"
                height={44}
                src={basePathService.withBasePath("/Logo.png")}
                width={44}
              />
              <span>{siteConfig.name}</span>
            </Link>

            <Separator orientation="vertical" className="hidden h-5 sm:block" />

            <div className="hidden items-center gap-0.5 sm:flex">
              {this.visibleItems().map((item) => (
                <span key={item.href}>{this.renderItem(item)}</span>
              ))}
            </div>
          </div>

          <Button
            className="hidden text-sm text-muted hover:text-foreground sm:inline-flex"
            isDisabled={isSigningOut}
            size="sm"
            variant="ghost"
            onPress={this.signOut}
          >
            <LogOut aria-hidden="true" size={15} />
            {isSigningOut ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}
          </Button>

          <Button
            isIconOnly
            variant="ghost"
            aria-expanded={isMenuOpen}
            aria-label={
              isMenuOpen ? "Close navigation menu" : "Open navigation menu"
            }
            className="relative size-10 min-w-0 p-0 text-foreground sm:hidden"
            type="button"
            onPress={this.toggleMenu}
          >
            <span
              className={`absolute left-2.5 top-3.5 h-0.5 w-5 bg-current transition-transform ${isMenuOpen ? "translate-y-1.5 rotate-45" : ""
                }`}
            />
            <span
              className={`absolute left-2.5 top-5 h-0.5 w-5 bg-current transition-opacity ${isMenuOpen ? "opacity-0" : ""
                }`}
            />
            <span
              className={`absolute left-2.5 top-6.5 h-0.5 w-5 bg-current transition-transform ${isMenuOpen ? "-translate-y-1.5 -rotate-45" : ""
                }`}
            />
          </Button>
        </div>

        {isMenuOpen ? (
          <div className="border-t border-separator px-4 py-4 sm:hidden">
            <div className="flex flex-col items-start gap-1">
              {this.visibleItems().map((item) => (
                <span key={item.href}>{this.renderItem(item)}</span>
              ))}
              <Button isDisabled={isSigningOut} size="sm" variant="ghost" onPress={this.signOut}>
                <LogOut aria-hidden="true" size={15} />
                {isSigningOut ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}
              </Button>
            </div>
          </div>
        ) : null}
      </nav>
    );
  }
}

export function Navbar() {
  const pathname = usePathname();

  if (pathname === "/login") return null;
  return <NavbarBase pathname={pathname} />;
}
