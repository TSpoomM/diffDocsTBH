export type NavItem = {
  href: string;
  isExternal?: boolean;
  label: string;
};

export const siteConfig = {
  name: "Compile Docs",
  navItems: [
    { href: "/", label: "Home" },
    { href: "/compare", label: "Compare" },
    { href: "/sandbox", label: "Sandbox" },
  ] satisfies NavItem[],
};
