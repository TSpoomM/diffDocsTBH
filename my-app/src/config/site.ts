export type NavItem = {
  href: string;
  isExternal?: boolean;
  label: string;
};

export const siteConfig = {
  name: "Diff Docs",
  navItems: [
    { href: "/compare", label: "Compare" },
    { href: "/forms", label: "ฟอร์มสายเรือ" },
    { href: "/sandbox", label: "Sandbox" },
  ] satisfies NavItem[],
};
