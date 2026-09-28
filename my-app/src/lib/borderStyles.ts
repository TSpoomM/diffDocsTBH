import clsx from "clsx";

export type BorderColor =
  "accent" | "danger" | "foreground" | "separator" | "success" | "warning";
export type BorderRadius = "none" | "sm" | "md" | "lg" | "full";
export type BorderWidth = "none" | "thin" | "medium" | "thick";

export type BorderProps = {
  bordered?: boolean;
  borderColor?: BorderColor;
  borderRadius?: BorderRadius;
  borderWidth?: BorderWidth;
};

const colorClasses: Record<BorderColor, string> = {
  accent: "border-accent",
  danger: "border-danger",
  foreground: "border-foreground",
  separator: "border-separator",
  success: "border-success",
  warning: "border-warning",
};

const radiusClasses: Record<BorderRadius, string> = {
  none: "rounded-none",
  sm: "rounded-sm",
  md: "rounded-md",
  lg: "rounded-lg",
  full: "rounded-full",
};

const widthClasses: Record<BorderWidth, string> = {
  none: "border-0",
  thin: "border",
  medium: "border-2",
  thick: "border-4",
};

export function borderClassNames({
  bordered = false,
  borderColor = "separator",
  borderRadius,
  borderWidth = "thin",
}: BorderProps) {
  return clsx(
    bordered ? widthClasses[borderWidth] : null,
    bordered ? colorClasses[borderColor] : null,
    borderRadius ? radiusClasses[borderRadius] : null,
  );
}
