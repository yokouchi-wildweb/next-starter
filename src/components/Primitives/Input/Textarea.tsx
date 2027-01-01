// src/components/Primitives/Input/Textarea.tsx

"use client";

import * as React from "react";

import { cn } from "@/lib/cn";

import { useTypedBeforeReady } from "./useTypedBeforeReady";

function Textarea({ className, ref: outerRef, ...props }: React.ComponentProps<"textarea">) {
  const { ref, shown } = useTypedBeforeReady(outerRef, props.value, props.onChange);
  return (
    <textarea
      ref={ref}
      className={cn(
        "border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:bg-input/30 flex field-sizing-content min-h-16 w-full rounded-md border bg-transparent px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        className,
      )}
      {...props}
      {...(shown === undefined ? {} : { value: shown as typeof props.value })}
      data-slot="textarea"
    />
  );
}

export { Textarea };
