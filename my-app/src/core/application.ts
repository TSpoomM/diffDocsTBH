import { PageModel } from "./models/page.model";
import { SiteConfigModel } from "./models/siteConfig.model";
import { PageRegistryService } from "./services/registry.service";

const isProduction = process.env.NODE_ENV === "production";

class Application {
  readonly pages: PageRegistryService;
  readonly siteConfig: SiteConfigModel;

  constructor() {
    const pages = [
      new PageModel({
        key: "compare",
        title: "เปรียบเทียบเอกสาร",
        href: "/compare",
        description:
          "เปรียบเทียบ PDF สแกน 2 ไฟล์ด้วย OCR และแสดงว่าหน้าไหน บรรทัดไหน ต่างกันอย่างไร",
      }),
      new PageModel({
        key: "sandbox",
        title: "Sandbox",
        href: "/sandbox",
        description: "ตัวอย่าง component กลางและ theme",
        group: "tools",
        devOnly: true,
      }),
    ];

    this.pages = new PageRegistryService(pages);
    this.siteConfig = new SiteConfigModel({
      name: "TBH Compile Docs",
      description: "ระบบเปรียบเทียบเอกสาร บริษัท ยางไทยปักษ์ใต้ จำกัด",
      pages: pages.filter((page) => !page.devOnly || !isProduction),
    });
  }
}

export const application = new Application();
