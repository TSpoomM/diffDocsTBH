"use client";

import Image from "next/image";
import { Eye, EyeOff } from "lucide-react";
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
      <main className="relative grid min-h-screen w-full place-items-center overflow-hidden bg-background px-4 py-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 [background-image:radial-gradient(var(--separator)_1px,transparent_1px)] [background-size:20px_20px] [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_70%)]"
        />
        <div className="relative z-10 grid w-full max-w-[380px] gap-6">
        <div className="grid justify-items-center gap-3 text-center">
          <Image
            priority
            unoptimized
            alt="TBH"
            className="size-12 object-contain"
            height={48}
            src={basePathService.withBasePath("/Logo.png")}
            width={48}
          />
          <div className="grid gap-1">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              เข้าสู่ระบบจัดการเอกสาร
            </h1>
            <p className="text-sm text-muted">บริษัท ยางไทยปักษ์ใต้ จำกัด</p>
          </div>
        </div>
        <Card
          className="relative !rounded-xl !border-separator !bg-surface p-6 shadow-[0_1px_2px_rgb(24_24_27/0.04),0_8px_24px_-12px_rgb(24_24_27/0.12)]"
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
                "!h-10 !min-h-10 focus-within:ring-3 focus-within:ring-accent/15",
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
                "!h-10 !min-h-10 focus-within:ring-3 focus-within:ring-accent/15",
            }}
            onChange={(password) => this.setState({ password })}
          />

          <Button
            className="mt-2 !h-10 w-full font-medium"
            isPending={isSubmitting}
            type="submit"
            variant="primary"
          >
            {isSubmitting ? <><Spinner size="sm" /> กำลังเข้าสู่ระบบ...</> : "เข้าสู่ระบบ"}
          </Button>
        </Form>
        </Card>
        </div>
      </main>
    );
  }
}
