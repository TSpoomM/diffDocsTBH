"use client";

import Image from "next/image";
import { Eye, EyeOff } from "lucide-react";
import { Component, type FormEvent } from "react";

import { Button, Card, Input, Toast } from "@/components/ui";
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
      window.location.assign(basePathService.withBasePath("/"));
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
      <main className="relative grid min-h-screen w-full place-items-center overflow-hidden bg-background px-[14px] py-[40px]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-[8vw] -top-[16vw] size-[42vw] min-h-[520px] min-w-[520px] rounded-full bg-accent-soft max-[700px]:-right-[160px] max-[700px]:-top-[190px] max-[700px]:size-[360px] max-[700px]:min-h-0 max-[700px]:min-w-0"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-[35vw] -right-[3vw] size-[62vw] min-h-[760px] min-w-[760px] rounded-full bg-accent max-[900px]:-bottom-[300px] max-[900px]:-right-[280px] max-[900px]:size-[620px] max-[900px]:min-h-0 max-[900px]:min-w-0 max-[700px]:-bottom-[250px] max-[700px]:-right-[300px] max-[700px]:size-[500px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-[58px] top-[28%] size-[214px] rounded-full bg-sidebar max-[900px]:-left-[80px] max-[900px]:size-[150px] max-[700px]:-left-[96px] max-[700px]:bottom-[12%] max-[700px]:top-auto"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-[10%] top-[12%] h-[28px] w-[118px] rounded-full bg-white/80 max-[900px]:hidden"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-[14%] left-[22%] size-[72px] rounded-full bg-accent-soft max-[900px]:hidden"
        />
        <Card
          className="relative z-10 w-full max-w-[620px] !rounded-[8px] !border-separator !bg-surface px-[48px] py-[40px] shadow-[0_18px_48px_rgba(20,33,28,0.12)] max-[700px]:px-[24px] max-[700px]:py-[32px]"
          contentClassName="!p-0"
        >
        <form
          className="grid gap-[16px]"
          onSubmit={this.handleSubmit}
        >
          <div className="mb-[16px] grid justify-items-center gap-[8px] text-center">
            <Image
              priority
              unoptimized
              alt="TBH"
              className="h-[98px] w-[98px] object-contain"
              height={98}
              src={basePathService.withBasePath("/Logo.png")}
              width={98}
            />
            <h1 className="m-0 text-[20px] font-semibold text-muted max-[700px]:text-[18px]">
              เข้าสู่ระบบ
            </h1>
            <p className="m-0 text-[24px] font-extrabold text-foreground max-[700px]:text-[21px]">
              ระบบจัดการเอกสาร
            </p>
            <p className="m-0 text-[15px] font-medium text-muted max-[700px]:text-[14px]">
              บริษัท ยางไทยปักษ์ใต้ จำกัด
            </p>
          </div>

          <Input
            isRequired
            inputClassName="!text-[20px] !text-field-foreground placeholder:!text-field-placeholder"
            inputProps={{ id: "login-userInv", autoComplete: "username" }}
            isDisabled={isSubmitting}
            label="ชื่อผู้ใช้"
            labelClassName="sr-only"
            name="userInv"
            placeholder="ชื่อผู้ใช้"
            value={userInv}
            wrapperProps={{
              className:
                "!h-[54px] !min-h-[54px] !rounded-[8px] !border !border-field-border !bg-surface !px-[16px] focus-within:!border-accent focus-within:ring-4 focus-within:ring-accent/15",
            }}
            onChange={(userInv) => this.setState({ userInv })}
          />

          <Input
            isRequired
            inputClassName="!text-[20px] !text-field-foreground placeholder:!text-field-placeholder"
            inputProps={{
              id: "login-password",
              autoComplete: "current-password",
            }}
            isDisabled={isSubmitting}
            label="รหัสผ่าน"
            labelClassName="sr-only"
            name="password"
            placeholder="รหัสผ่าน"
            suffix={
              <Button
                isIconOnly
                aria-label={showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                aria-pressed={showPassword}
                className="!size-[30px] !min-w-0 !bg-transparent !p-0 text-accent hover:text-accent-hover"
                type="button"
                variant="ghost"
                onPress={this.toggleShowPassword}
              >
                {showPassword ? (
                  <EyeOff aria-hidden="true" size={30} />
                ) : (
                  <Eye aria-hidden="true" size={30} />
                )}
              </Button>
            }
            type={showPassword ? "text" : "password"}
            value={password}
            wrapperProps={{
              className:
                "!h-[54px] !min-h-[54px] !rounded-[8px] !border !border-field-border !bg-surface !px-[16px] focus-within:!border-accent focus-within:ring-4 focus-within:ring-accent/15",
            }}
            onChange={(password) => this.setState({ password })}
          />

          <Button
            className="mt-[2px] !h-[52px] w-full !rounded-[8px] !border !border-accent !bg-accent !text-[20px] !font-black !text-accent-foreground shadow-[0_10px_22px_rgba(11,107,67,0.22)] hover:enabled:-translate-y-px hover:enabled:!bg-accent-hover disabled:opacity-60 disabled:shadow-none"
            isDisabled={isSubmitting}
            type="submit"
            variant="primary"
          >
            {isSubmitting ? "กำลังเข้าสู่ระบบ..." : "เข้าสู่ระบบ"}
          </Button>
        </form>
        </Card>
      </main>
    );
  }
}
