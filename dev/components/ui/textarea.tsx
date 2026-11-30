import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

// shadcn/ui's Textarea, for typechecking only.
export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea data-slot="textarea" className={cn(className)} {...props} />;
}
