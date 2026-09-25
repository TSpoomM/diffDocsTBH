import clsx from "clsx";

export type BorderColor =
  | "accent"
  | "danger"
  | "default"
  | "foreground"
  | "separator"
  | "success"
  | "warning";

export type BorderRadius = "none" | "sm" | "md" | "lg" | "xl" | "full";
export type BorderWidth = "none" | "thin" | "medium" | "thick";

export type BorderProps = {
  bordered?: boolean;
  borderColor?: BorderColor;
  borderRadius?: BorderRadius;
  borderWidth?: BorderWidth;
};

const borderColorClass: Record<BorderColor, string> = {
  accent: "border-accent",
  danger: "border-danger",
  default: "border-default",
  foreground: "border-foreground",
  separator: "border-separator",
  success: "border-success",
  warning: "border-warning",
};

const borderRadiusClass: Record<BorderRadius, string> = {
  none: "rounded-none",
  sm: "rounded-sm",
  md: "rounded-md",
  lg: "rounded-lg",
  xl: "rounded-xl",
  full: "rounded-full",
};

const borderWidthClass: Record<BorderWidth, string> = {
  none: "border-0",
  thin: "border",
  medium: "border-2",
  thick: "border-4",
};

export function borderClassNames({
  bordered = true,
  borderColor = "separator",
  borderRadius,
  borderWidth = "thin",
}: BorderProps) {
  if (!bordered || borderWidth === "none") {
    return clsx(borderWidthClass.none, borderRadius && borderRadiusClass[borderRadius]);
  }

  return clsx(
    borderWidthClass[borderWidth],
    borderColorClass[borderColor],
    borderRadius && borderRadiusClass[borderRadius],
  );
}
