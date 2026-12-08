import React from "react";
import { cn } from "@/lib/utils";

interface LogoIconProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  size?: number;
  disableDarkInvert?: boolean;
}

export function LogoIcon({
  size = 40,
  disableDarkInvert = false,
  className,
  style,
  ...props
}: LogoIconProps) {
  const displaySize = Math.round(size * 1.5);
  const sharedClass = cn("select-none shrink-0 object-contain rounded-xl", className);

  if (disableDarkInvert) {
    return (
      <>
        <img
          src="/logo-light.png"
          alt="KelasKuy Logo Icon"
          width={displaySize}
          height={displaySize}
          className={cn(sharedClass, "block dark:hidden")}
          style={{ width: displaySize, height: displaySize, ...style }}
          {...props}
        />
        <img
          src="/logo-dark.png"
          alt="KelasKuy Logo Icon"
          width={displaySize}
          height={displaySize}
          className={cn(sharedClass, "hidden dark:block")}
          style={{ width: displaySize, height: displaySize, ...style }}
          {...props}
        />
      </>
    );
  }

  return (
    <>
      <img
        src="/logo-light.png"
        alt="KelasKuy Logo Icon"
        width={displaySize}
        height={displaySize}
        className={cn(sharedClass, "block dark:hidden")}
        style={{ width: displaySize, height: displaySize, ...style }}
        {...props}
      />
      <img
        src="/logo-dark.png"
        alt="KelasKuy Logo Icon"
        width={displaySize}
        height={displaySize}
        className={cn(sharedClass, "hidden dark:block")}
        style={{ width: displaySize, height: displaySize, ...style }}
        {...props}
      />
    </>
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
    const logoHeight = Math.max(44, Math.round(size * 1.65));
    return (
      <span
        aria-label="KelasKuy"
        className={cn("inline-flex items-center select-none shrink-0", className)}
      >
        <img
          src="/logo-full-light.png"
          alt="KelasKuy"
          className="block dark:hidden w-auto object-contain"
          style={{ height: logoHeight }}
        />
        <img
          src="/logo-full-dark.png"
          alt="KelasKuy"
          className="hidden dark:block w-auto object-contain rounded-md"
          style={{ height: logoHeight }}
        />
      </span>
    );
  }

  return <LogoIcon size={size} disableDarkInvert={disableDarkInvert} className={className} />;
}
