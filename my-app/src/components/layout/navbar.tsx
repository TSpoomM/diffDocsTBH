"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Component } from "react";

import { siteConfig, type NavItem } from "@/config/site";
import { Button, Toast } from "@/components/ui";
import { basePathService } from "@/core/services/client/basePath.service";
import { sessionApiService } from "@/core/services/client/session-api.service";

type NavbarProps = {
  pathname: string;
};

type NavbarState = {
  isMenuOpen: boolean;
  isSigningOut: boolean;
};

class NavbarBase extends Component<NavbarProps, NavbarState> {
  state: NavbarState = {
    isMenuOpen: false,
    isSigningOut: false,
  };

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
    const className = `rounded-full px-3 py-1.5 text-base font-medium transition-colors ${
      isActive
        ? "bg-accent-soft text-accent font-semibold"
        : "text-muted hover:text-foreground"
    }`;

    if (item.isExternal) {
      return (
        <a
          className={className}
          href={item.href}
          rel="noopener noreferrer"
          target="_blank"
          onClick={this.closeMenu}
        >
          {item.label}
        </a>
      );
    }

    return (
      <Link
        aria-current={isActive ? "page" : undefined}
        className={className}
        href={item.href}
        onClick={this.closeMenu}
      >
        {item.label}
      </Link>
    );
  }

  render() {
    const { isMenuOpen, isSigningOut } = this.state;
    const compact = this.props.pathname === "/compare";

    return (
      <nav className={`sticky top-0 z-40 border-b border-separator bg-surface/95 backdrop-blur ${compact ? "" : "shadow-[0_1px_12px_rgba(0,91,50,0.06)]"}`}>
        <div className={`mx-auto flex max-w-6xl items-center justify-between px-4 sm:px-6 ${compact ? "h-16" : "h-23"}`}>
          <Link
            className={`flex items-center gap-3 font-semibold ${compact ? "text-lg" : "ml-10 text-xl"}`}
            href="/"
          >
            <Image
              priority
              alt="TBH"
              className={`${compact ? "size-9" : "size-11"} object-contain`}
              height={44}
              src={basePathService.withBasePath("/Logo.png")}
              width={44}
            />
            <span>{siteConfig.name}</span>
          </Link>

          <div className="hidden items-center gap-2 sm:flex">
            {siteConfig.navItems.map((item) => (
              <span key={item.href}>{this.renderItem(item)}</span>
            ))}
            <Button isDisabled={isSigningOut} onPress={this.signOut} variant="ghost">
              {isSigningOut ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}
            </Button>
          </div>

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
            <div className="mx-auto flex max-w-6xl flex-col items-start gap-2">
              {siteConfig.navItems.map((item) => (
                <span key={item.href}>{this.renderItem(item)}</span>
              ))}
              <Button isDisabled={isSigningOut} onPress={this.signOut} variant="ghost">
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
