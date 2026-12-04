import React from "react";
import { cn } from "@/lib/utils";

interface LogoIconProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  size?: number;
  disableDarkInvert?: boolean;
}

export function LogoIcon({ size = 40, disableDarkInvert = false, className, style, ...props }: LogoIconProps) {
  // Multiply the base size by 3 for 3x scaling
  const displaySize = size * 3;
  return (
    <img
      src="/logo.png"
      alt="KelasKuy Logo Icon"
      width={displaySize}
      height={displaySize}
      className={cn(
        "select-none shrink-0 rounded-full object-contain",
        !disableDarkInvert && "dark:brightness-0 dark:invert",
        className
      )}
      style={{ width: displaySize, height: displaySize, ...style }}
      {...props}
    />
  );
}

export function Logo({
  className,
  size = 32,
  showText = true,
  disableDarkInvert = false,
}: {
  className?: string;
  size?: number;
  showText?: boolean;
  disableDarkInvert?: boolean;
}) {
  if (showText) {
    const kHeight = Math.round(size * 0.78);
    const textSize = Math.round(size * 0.88);
    const kGapAfter = Math.max(1, Math.round(size * 0.03));
    const kGapBefore = Math.max(2, Math.round(size * 0.08));
    const kIconClass = cn(
      "inline-block shrink-0 object-contain",
      !disableDarkInvert && "dark:brightness-0 dark:invert"
    );

    return (
      <span
        aria-label="KelasKuy"
        className={cn(
          "inline-flex items-baseline select-none shrink-0 font-bold tracking-tight leading-none text-[#273D52]",
          !disableDarkInvert && "dark:text-white",
          className
        )}
        style={{ fontSize: textSize }}
      >
        <img
          src="/logo-k.png"
          alt=""
          aria-hidden="true"
          className={kIconClass}
          style={{ height: kHeight, width: "auto", marginRight: kGapAfter }}
        />
        <span>elas</span>
        <img
          src="/logo-k.png"
          alt=""
          aria-hidden="true"
          className={kIconClass}
          style={{ height: kHeight, width: "auto", marginLeft: kGapBefore, marginRight: kGapAfter }}
        />
        <span>uy</span>
      </span>
    );
  }

  return <LogoIcon size={size} disableDarkInvert={disableDarkInvert} className={className} />;
}
