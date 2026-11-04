import * as React from "react";

import { cn } from "@/lib/utils";

type BadgeProps = React.ComponentProps<"span"> & {
  variant?: "default" | "secondary" | "outline" | "success";
};

const variants = {
  default: "border-transparent bg-primary text-primary-foreground",
  secondary: "border-transparent bg-secondary text-secondary-foreground",
  outline: "border-border bg-card text-muted-foreground",
  success: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

function Badge({ className, variant = "default", ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      className={cn(
        "inline-flex h-6 items-center rounded-md border px-2 text-xs font-medium tabular-nums",
        variants[variant],
        className
      )}
      {...props}
    />
  );
}

export { Badge };
