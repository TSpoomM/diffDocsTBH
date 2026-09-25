import Image from "next/image";
import { Card } from "@/src/components/ui/card";

const swatches = [
  ["accent", "bg-accent text-accent-foreground"],
  ["brand", "bg-brand text-brand-foreground"],
  ["background", "bg-background text-foreground border border-separator"],
  ["surface", "bg-surface text-surface-foreground border border-separator"],
  ["success", "bg-success text-success-foreground"],
  ["warning", "bg-warning text-warning-foreground"],
  ["danger", "bg-danger text-danger-foreground"],
  ["muted", "bg-muted text-background"],
] as const;

export function ThemeSections() {
  return (
    <>
      <Card
        bordered
        borderColor="separator"
        contentAlign="stretch"
        description="Logo and IBM Plex Sans / IBM Plex Sans Thai."
        title="Logo & Font"
        variant="secondary"
      >
        <div className="flex items-center gap-4">
          <Image alt="TBH" height={64} src="/Logo.png" width={64} />
          <div>
            <p className="text-xl font-bold">ระบบจัดทำสติกเกอร์</p>
            <p className="text-muted">บริษัท ยางไทยปักษ์ใต้ จำกัด</p>
          </div>
        </div>
        <div className="space-y-1">
          <p className="font-normal">Regular 400 — The quick brown fox / สวัสดีชาวโลก</p>
          <p className="font-medium">Medium 500 — The quick brown fox / สวัสดีชาวโลก</p>
          <p className="font-semibold">SemiBold 600 — The quick brown fox / สวัสดีชาวโลก</p>
          <p className="font-bold">Bold 700 — The quick brown fox / สวัสดีชาวโลก</p>
        </div>
      </Card>

      <Card
        bordered
        borderColor="separator"
        contentAlign="stretch"
        description="Theme tokens in styles/globals.css."
        title="Colors"
        variant="secondary"
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {swatches.map(([name, classes]) => (
            <div
              key={name}
              className={`rounded-xl p-4 text-sm font-medium ${classes}`}
            >
              {name}
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
