import localFont from "next/font/local";

// Latin glyphs. Weight 500 falls back to 400, 700 falls back to 600 (no such files provided).
export const fontPlexSans = localFont({
  src: [
    { path: "../../public/font/IBMPlexSans-Regular.ttf", weight: "400", style: "normal" },
    { path: "../../public/font/IBMPlexSans-SemiBold.ttf", weight: "600", style: "normal" },
    { path: "../../public/font/IBMPlexSans-BoldItalic.ttf", weight: "700", style: "italic" },
  ],
  variable: "--font-plex-sans",
  display: "swap",
});

// Thai glyphs. IBM Plex Sans has no Thai, so the browser falls through to this family.
export const fontPlexThai = localFont({
  src: [
    { path: "../../public/font/IBMPlexSansThai-Regular.ttf", weight: "400", style: "normal" },
    { path: "../../public/font/IBMPlexSansThai-Medium.ttf", weight: "500", style: "normal" },
    { path: "../../public/font/IBMPlexSansThai-Bold.ttf", weight: "700", style: "normal" },
  ],
  variable: "--font-plex-thai",
  display: "swap",
});

export const fontVariables = `${fontPlexSans.variable} ${fontPlexThai.variable}`;
