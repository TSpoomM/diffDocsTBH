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
    // Real sample jobs live only on a developer's machine (see SampleLibraryService).
    ...(process.env.NODE_ENV !== "production" ? [{ href: "/samples", label: "ทดสอบงานจริง" }] : []),
    { href: "/sandbox", label: "Sandbox" },
  ] satisfies NavItem[],
};
