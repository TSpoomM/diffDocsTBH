"use client";

import Image from "next/image";
import { ArrowRight, Eye, EyeOff, FileSearch, GitCompareArrows, ScanText } from "lucide-react";
import { Component, type FormEvent } from "react";

import { Button, Card, Form, Input, Spinner, Toast } from "@/components/ui";
import { ApiError } from "@/core/services/client/http.service";
import { basePathService } from "@/core/services/client/basePath.service";
import { loginApiService } from "@/core/services/client/login-api.service";

type LoginPageState = {
  userInv: string;
  password: string;
  showPassword: boolean;
  isSubmitting: boolean;
};

export default class LoginPage extends Component<object, LoginPageState> {
  state: LoginPageState = {
    userInv: "",
    password: "",
    showPassword: false,
    isSubmitting: false,
  };

  private handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const { userInv, password, isSubmitting } = this.state;

    if (isSubmitting) return;

    if (!userInv.trim() || !password) {
      Toast.warning("กรุณากรอกชื่อผู้ใช้และรหัสผ่าน", { description: !userInv.trim() ? "ยังไม่ได้กรอกชื่อผู้ใช้" : "ยังไม่ได้กรอกรหัสผ่าน" });

      return;
    }

    this.setState({ isSubmitting: true });
    try {
      await loginApiService.login(userInv.trim(), password);
      window.location.assign(basePathService.withBasePath("/compare"));
    } catch (cause) {
      this.setState({ isSubmitting: false });
      // Here 401 means the username or password is wrong, not an expired session.
      if (cause instanceof ApiError && cause.status === 401) {
        Toast.danger("เข้าสู่ระบบไม่สำเร็จ", { description: `${cause.message} · ตรวจตัวพิมพ์และภาษาของแป้นพิมพ์ แล้วลองใหม่`, timeout: 10000 });
      } else {
        Toast.error(cause, "เข้าสู่ระบบไม่สำเร็จ");
      }
    }
  };

  private toggleShowPassword = () => {
    this.setState(({ showPassword }) => ({ showPassword: !showPassword }));
  };

  render() {
    const { userInv, password, showPassword, isSubmitting } = this.state;

    return (
      <main className="relative grid min-h-screen w-full overflow-hidden bg-background lg:grid-cols-[1.1fr_1fr]">
        {/* Hero: an emerald panel with drifting light, shown beside the form on wide screens. */}
        <section
          aria-hidden="true"
          className="relative hidden overflow-hidden bg-[linear-gradient(140deg,#064e3b_0%,#047857_45%,#0d9488_100%)] p-12 text-white lg:flex lg:flex-col lg:justify-between"
        >
          <div className="animate-float-blob pointer-events-none absolute -left-24 -top-24 size-[28rem] rounded-full bg-emerald-300/30 blur-3xl" />
          <div className="animate-float-blob pointer-events-none absolute -bottom-32 right-[-6rem] size-[32rem] rounded-full bg-teal-300/25 blur-3xl [animation-delay:-6s]" />
          <div className="animate-float-blob pointer-events-none absolute left-1/3 top-1/2 size-64 rounded-full bg-lime-200/15 blur-3xl [animation-delay:-12s]" />
          <div className="pointer-events-none absolute inset-0 [background-image:linear-gradient(rgb(255_255_255/0.07)_1px,transparent_1px),linear-gradient(90deg,rgb(255_255_255/0.07)_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(ellipse_at_30%_40%,black_10%,transparent_75%)]" />

          <div className="relative flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-2xl bg-white/95 shadow-lg shadow-emerald-950/30">
              <Image
                priority
                unoptimized
                alt=""
                className="size-8 object-contain"
                height={48}
                src={basePathService.withBasePath("/Logo.png")}
                width={48}
              />
            </span>
            <span className="text-lg font-bold tracking-tight">Diff Docs</span>
          </div>

          <div className="relative grid max-w-md gap-8">
            <div className="grid gap-4">
              <span className="w-fit rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-medium tracking-wide backdrop-blur">
                SI · BL Document Check
              </span>
              <h2 className="text-4xl font-bold leading-tight tracking-tight">
                ตรวจเทียบเอกสาร
                <br />
                <span className="bg-gradient-to-r from-emerald-200 via-lime-100 to-teal-100 bg-clip-text text-transparent">
                  แม่นยำ รวดเร็ว
                </span>
              </h2>
              <p className="text-[0.9375rem] leading-relaxed text-emerald-50/80">
                เปรียบเทียบ SI กับ Draft BL หาจุดที่ไม่ตรงกัน และไฮไลต์ให้เห็นในเอกสารทันที
              </p>
            </div>

            <ul className="grid gap-3">
              {[
                { icon: GitCompareArrows, text: "เทียบ SI กับ BL แบบอัตโนมัติ" },
                { icon: ScanText, text: "อ่านข้อความจาก PDF ด้วย OCR" },
                { icon: FileSearch, text: "ไฮไลต์จุดต่างบนเอกสารจริง" },
              ].map(({ icon: Icon, text }) => (
                <li
                  key={text}
                  className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/[0.08] px-4 py-3 text-sm backdrop-blur-md"
                >
                  <span className="grid size-8 place-items-center rounded-xl bg-white/15">
                    <Icon size={16} />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
          </div>

          <p className="relative text-xs text-emerald-50/60">© บริษัท ยางไทยปักษ์ใต้ จำกัด</p>
        </section>

        {/* Form side */}
        <section className="relative grid place-items-center px-4 py-10 sm:px-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 [background-image:radial-gradient(color-mix(in_oklab,var(--accent)_22%,transparent)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_at_center,black_10%,transparent_70%)]"
          />
          <div
            aria-hidden="true"
            className="animate-float-blob pointer-events-none absolute right-[10%] top-[12%] size-72 rounded-full bg-emerald-400/15 blur-3xl"
          />
        <div className="animate-fade-up relative z-10 grid w-full max-w-[400px] gap-7">
        <div className="grid justify-items-center gap-4 text-center lg:justify-items-start lg:text-left">
          <span className="grid size-14 place-items-center rounded-2xl bg-surface shadow-[0_8px_24px_-8px_rgb(5_150_105/0.45)] ring-1 ring-accent/20 lg:hidden">
            <Image
              priority
              unoptimized
              alt="TBH"
              className="size-10 object-contain"
              height={48}
              src={basePathService.withBasePath("/Logo.png")}
              width={48}
            />
          </span>
          <div className="grid gap-1.5">
            <p className="eyebrow">ยินดีต้อนรับกลับมา</p>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              เข้าสู่ระบบ<span className="text-gradient">จัดการเอกสาร</span>
            </h1>
            <p className="text-sm text-muted">บริษัท ยางไทยปักษ์ใต้ จำกัด</p>
          </div>
        </div>
        <Card
          className="relative !rounded-3xl !border-white/60 !bg-surface/80 p-7 shadow-[0_1px_2px_rgb(6_78_59/0.05),0_24px_60px_-20px_rgb(6_78_59/0.3)] backdrop-blur-xl dark:!border-separator"
          contentClassName="!p-0"
        >
        <Form
          className="grid gap-4"
          onSubmit={this.handleSubmit}
        >
          <Input
            isRequired
            inputClassName="!text-[0.9375rem]"
            inputProps={{ id: "login-userInv", autoComplete: "username" }}
            isDisabled={isSubmitting}
            label="ชื่อผู้ใช้"
            labelClassName="text-sm font-medium"
            name="userInv"
            placeholder="ชื่อผู้ใช้"
            value={userInv}
            wrapperProps={{
              className:
                "!h-11 !min-h-11 !rounded-xl transition-shadow focus-within:ring-4 focus-within:ring-accent/15",
            }}
            onChange={(userInv) => this.setState({ userInv })}
          />

          <Input
            isRequired
            inputClassName="!text-[0.9375rem]"
            inputProps={{
              id: "login-password",
              autoComplete: "current-password",
            }}
            isDisabled={isSubmitting}
            label="รหัสผ่าน"
            labelClassName="text-sm font-medium"
            name="password"
            placeholder="รหัสผ่าน"
            suffix={
              <Button
                isIconOnly
                aria-label={showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                aria-pressed={showPassword}
                className="!size-7 !min-w-0 !bg-transparent !p-0 text-muted hover:text-foreground"
                type="button"
                variant="ghost"
                onPress={this.toggleShowPassword}
              >
                {showPassword ? (
                  <EyeOff aria-hidden="true" size={17} />
                ) : (
                  <Eye aria-hidden="true" size={17} />
                )}
              </Button>
            }
            type={showPassword ? "text" : "password"}
            value={password}
            wrapperProps={{
              className:
                "!h-11 !min-h-11 !rounded-xl transition-shadow focus-within:ring-4 focus-within:ring-accent/15",
            }}
            onChange={(password) => this.setState({ password })}
          />

          <Button
            className="group mt-2 !h-11 w-full !rounded-xl font-semibold"
            isPending={isSubmitting}
            type="submit"
            variant="primary"
          >
            {isSubmitting ? (
              <><Spinner size="sm" /> กำลังเข้าสู่ระบบ...</>
            ) : (
              <>
                เข้าสู่ระบบ
                <ArrowRight aria-hidden="true" className="transition-transform duration-200 group-hover:translate-x-1" size={17} />
              </>
            )}
          </Button>
        </Form>
        </Card>
        </div>
        </section>
      </main>
    );
  }
}
