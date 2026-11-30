import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

// The props of shadcn/ui's Button that the registry uses, for typechecking only.
export function Button({
  className,
  variant: _variant = "default",
  size: _size = "default",
  ...props
}: ComponentProps<"button"> & {
  variant?: "default" | "destructive" | "outline" | "secondary" | "ghost" | "link";
  size?: "default" | "sm" | "lg" | "icon";
}) {
  return <button data-slot="button" className={cn(className)} {...props} />;
}
