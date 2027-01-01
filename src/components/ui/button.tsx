/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "md" | "lg" | "icon";

const base =
  "tap inline-flex select-none items-center justify-center gap-2 rounded-md font-semibold tracking-tight " +
  // Only cheap properties are transitioned (never `transition: all`).
  "transition-[transform,background-color,color,border-color,opacity] duration-200 ease-premium " +
  "active:translate-y-px disabled:pointer-events-none disabled:opacity-40";

const variants: Record<Variant, string> = {
  primary: "bg-inverse text-on-inverse hover:opacity-90",
  secondary: "border border-line-strong bg-transparent text-fg hover:bg-surface-hover",
  ghost: "text-muted hover:bg-surface-hover hover:text-fg",
  danger: "border border-red-500/20 bg-red-500/10 text-red-600 hover:bg-red-500/20 dark:text-red-400",
};

const sizes: Record<Size, string> = {
  md: "px-4 py-2.5 text-[13px]",
  lg: "px-5 py-3 text-[13.5px] sm:px-6 sm:py-3.5 sm:text-sm",
  icon: "p-2.5",
};

type StyleProps = { variant?: Variant; size?: Size };

export function buttonClasses({ variant = "primary", size = "md" }: StyleProps = {}, className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

export function Button({
  variant,
  size,
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & StyleProps) {
  return <button type={type} className={buttonClasses({ variant, size }, className)} {...props} />;
}

export function ButtonLink({ variant, size, className, ...props }: ComponentProps<typeof Link> & StyleProps) {
  return <Link className={buttonClasses({ variant, size }, className)} {...props} />;
}
