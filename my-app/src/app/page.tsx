"use client";

import Link from "next/link";
import { Component } from "react";
import {
  ArrowRight,
  ArrowLeftRight,
  ListChecks,
  ScanText,
  ShieldCheck,
  UploadCloud,
  type LucideIcon,
} from "lucide-react";

type Tool = {
  href: string;
  icon: LucideIcon;
  title: string;
  description: string;
  primary?: boolean;
};

const tools: Tool[] = [
  {
    href: "/compare",
    icon: ArrowLeftRight,
    title: "เปรียบเทียบ SI กับ BL",
    description:
      "ใส่ SI และ BL ระบบจะชี้จุดที่ไม่ตรงกัน ข้อมูลที่ขาด และจุดที่ควรให้คนตรวจ บนเอกสารจริง",
    primary: true,
  },
  {
    href: "/customers",
    icon: ListChecks,
    title: "รายการตรวจตามลูกค้า",
    description:
      "กำหนดว่าลูกค้าแต่ละรายต้องตรวจหัวข้อไหน ข้อความที่ต้องมี และข้อความที่ห้ามมีใน BL",
  },
];

const steps: { icon: LucideIcon; title: string; description: string }[] = [
  {
    icon: UploadCloud,
    title: "อัปโหลด",
    description: "เลือก SI และ BL ที่เป็น PDF",
  },
  {
    icon: ScanText,
    title: "อ่านเอกสาร",
    description: "อ่านข้อความใน PDF หรือใช้ OCR กับหน้าที่สแกน",
  },
  {
    icon: ShieldCheck,
    title: "ตรวจและสรุป",
    description: "ไฮไลต์จุดต่างบนทั้งสองไฟล์ ดาวน์โหลดรายงานได้",
  },
];

export default class HomePage extends Component {
  render() {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-4 py-10 sm:px-6 lg:py-14">
        <header className="max-w-2xl">
          <p className="eyebrow">Document checks</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-foreground sm:text-[2.125rem] sm:leading-[2.75rem]">
            ตรวจเอกสารส่งออกให้ครบ ก่อนส่งต่อ
          </h1>
          <p className="mt-3 text-[0.9375rem] leading-7 text-muted">
            เทียบ Shipping Instruction กับ Bill of Lading ทีละหัวข้อ
            ไฟล์ถูกอ่านในเบราว์เซอร์นี้เท่านั้น ไม่ถูกส่งออกไปที่อื่น
          </p>
        </header>

        <section aria-label="เครื่องมือ" className="grid gap-3 md:grid-cols-2">
          {tools.map((tool) => (
            <Link
              key={tool.href}
              className={`group panel flex flex-col gap-4 p-5 transition-[border-color,box-shadow] hover:border-field-border-hover hover:shadow-[0_4px_16px_-6px_rgb(24_24_27/0.12)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                tool.primary ? "ring-1 ring-accent/15" : ""
              }`}
              href={tool.href}
            >
              <span
                aria-hidden="true"
                className={`grid size-10 shrink-0 place-items-center rounded-lg border ${
                  tool.primary
                    ? "border-accent/20 bg-accent text-accent-foreground"
                    : "border-separator bg-surface-secondary text-foreground"
                }`}
              >
                <tool.icon size={18} strokeWidth={1.75} />
              </span>
              <span className="grid min-w-0 flex-1 gap-1">
                <span className="font-semibold tracking-tight text-foreground">
                  {tool.title}
                </span>
                <span className="text-sm leading-6 text-muted">{tool.description}</span>
              </span>
              <span
                className={`flex items-center gap-1 text-sm font-medium ${
                  tool.primary ? "text-accent" : "text-muted group-hover:text-foreground"
                }`}
              >
                {tool.primary ? "เริ่มตรวจ" : "เปิด"}
                <ArrowRight
                  aria-hidden="true"
                  className="transition-transform group-hover:translate-x-0.5"
                  size={15}
                />
              </span>
            </Link>
          ))}
        </section>

        <section aria-labelledby="how-title" className="grid gap-4">
          <h2 className="eyebrow" id="how-title">
            ขั้นตอน
          </h2>
          <ol className="grid gap-px overflow-hidden rounded-xl border border-separator bg-separator md:grid-cols-3">
            {steps.map((step, index) => (
              <li key={step.title} className="flex gap-3 bg-surface p-5">
                <span className="mt-0.5 font-mono text-xs tabular-nums text-muted">
                  0{index + 1}
                </span>
                <div className="grid gap-1">
                  <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <step.icon aria-hidden="true" className="text-muted" size={15} />
                    {step.title}
                  </p>
                  <p className="text-sm leading-6 text-muted">{step.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    );
  }
}
