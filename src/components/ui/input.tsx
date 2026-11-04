import * as React from "react";

import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      type={type}
      className={cn(
        "h-9 w-full rounded-md border border-input bg-card px-3 py-1 text-sm text-card-foreground shadow-sm outline-none transition placeholder:text-muted-foreground focus:ring-2 focus:ring-border disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
}

export { Input };
