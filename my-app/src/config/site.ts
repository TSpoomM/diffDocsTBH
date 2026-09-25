import { application } from "@/src/core/application";

export const siteConfig = application.siteConfig.toJSON();

export type SiteConfig = typeof siteConfig;
