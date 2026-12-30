import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Button({
  tone = "primary",
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & {
  tone?: "primary" | "paper";
}) {
  return <button type={type} className={cn("btn", className)} data-tone={tone} {...props} />;
}
