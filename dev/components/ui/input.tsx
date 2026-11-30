import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

// shadcn/ui's Input, for typechecking only.
export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input data-slot="input" className={cn(className)} {...props} />;
}
