import Link from "next/link";
import { FileStack, ScanText, Settings2, UploadCloud } from "lucide-react";

const workflowSteps = [
  {
    icon: UploadCloud,
    title: "Upload",
    description: "นำไฟล์เอกสารหรือรูปภาพเข้าระบบเพื่อเริ่มประมวลผล",
  },
  {
    icon: ScanText,
    title: "OCR",
    description: "อ่านข้อความจากเอกสาร แล้วเตรียมข้อมูลสำหรับตรวจทาน",
  },
  {
    icon: FileStack,
    title: "Compile",
    description:
      "รวมเนื้อหาที่ได้ให้อยู่ในชุดเอกสารเดียวที่ค้นหาและส่งต่อได้ง่าย",
  },
];

export default function HomePage() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-12 px-4 py-10 sm:px-6 lg:py-14">
      <section className="grid min-h-[calc(100vh-9rem)] items-center gap-10 pb-10 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="flex flex-col gap-7">
          <div className="flex w-fit items-center gap-2 rounded-full border border-separator bg-surface px-3 py-1.5 text-sm font-medium text-accent">
            <ScanText aria-hidden className="size-4" />
            OCR assisted document compiler
          </div>

          <div className="flex flex-col gap-4">
            <h1 className="max-w-3xl text-4xl font-semibold leading-tight text-foreground sm:text-5xl">
              Compile Docs
            </h1>
            <p className="max-w-2xl text-lg leading-8 text-muted">
              พื้นที่เริ่มต้นสำหรับเว็บที่ช่วยรวบรวมเอกสาร โดยใช้ OCR
              อ่านข้อมูลจากไฟล์ แล้วจัดให้พร้อมตรวจทาน รวมเล่ม และนำไปใช้งานต่อ
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-accent px-5 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-hover"
              href="/sandbox"
            >
              <Settings2 aria-hidden className="size-4" />
              Sandbox
            </Link>
            <a
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-separator bg-surface px-5 text-sm font-semibold text-foreground transition-colors hover:bg-surface-secondary"
              href="#workflow"
            >
              <FileStack aria-hidden className="size-4" />
              Workflow
            </a>
          </div>
        </div>

        <div className="grid gap-4 rounded-lg border border-separator bg-surface p-5 shadow-[0_18px_55px_rgba(0,91,50,0.08)]">
          <div className="rounded-md border border-separator bg-background p-4">
            <div className="mb-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Incoming document
                </p>
                <p className="text-sm text-muted">invoice-scan-0928.pdf</p>
              </div>
              <span className="rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
                OCR Ready
              </span>
            </div>
            <div className="space-y-2">
              <div className="h-3 w-11/12 rounded-full bg-surface-tertiary" />
              <div className="h-3 w-10/12 rounded-full bg-surface-tertiary" />
              <div className="h-3 w-8/12 rounded-full bg-surface-tertiary" />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {workflowSteps.map((step) => (
              <div
                key={step.title}
                className="rounded-md border border-separator bg-background p-4"
              >
                <step.icon aria-hidden className="mb-3 size-5 text-accent" />
                <p className="font-semibold text-foreground">{step.title}</p>
                <p className="mt-1 text-sm leading-6 text-muted">
                  {step.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section
        className="grid scroll-mt-24 gap-4 border-t border-separator pt-8 md:grid-cols-3"
        id="workflow"
      >
        {workflowSteps.map((step) => (
          <article key={step.title} className="flex gap-4">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <step.icon aria-hidden className="size-5" />
            </div>
            <div>
              <h2 className="font-semibold text-foreground">{step.title}</h2>
              <p className="mt-1 text-sm leading-6 text-muted">
                {step.description}
              </p>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
