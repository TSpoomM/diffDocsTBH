import { FC, useEffect, useState } from "react";
import { useTheme } from "next-themes";
import clsx from "clsx";
import { Moon, Sun } from "lucide-react";

// import { SunFilledIcon, MoonFilledIcon } from "@/src/components/icons";

export interface ThemeSwitchProps {
  className?: string;
  size?: number;
}

export const ThemeSwitch: FC<ThemeSwitchProps> = ({ className, size = 40 }) => {
  const [isMounted, setIsMounted] = useState(false);
  const { setTheme, resolvedTheme } = useTheme();

  const isLight = resolvedTheme === "light";

  const handleToggle = () => {
    setTheme(isLight ? "dark" : "light");
  };

  useEffect(() => {
    setIsMounted(true);
  }, []);


  if (!isMounted) return <div aria-hidden className={clsx("w-6 h-6", className)} />;

  return (
    <button
      aria-label={`Switch to ${isLight ? "dark" : "light"} mode`}
      className={clsx(
        "px-px transition-opacity hover:opacity-80 cursor-pointer",
        "inline-flex items-center justify-center",
        "w-auto h-auto bg-transparent rounded-lg text-muted",
        className,
      )}
      onClick={handleToggle}
    >
      {isLight ? <Sun size={size} /> : <Moon size={size} />}
    </button>
  );
};
