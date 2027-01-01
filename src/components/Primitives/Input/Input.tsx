// src/components/Primitives/Input/Input.tsx

"use client";

import * as React from "react";

import { cn } from "@/lib/cn";

import { useTypedBeforeReady } from "./useTypedBeforeReady";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, outerRef) => {
    const checkable = type === "checkbox";
    const { ref, shown } = useTypedBeforeReady(outerRef, checkable ? props.checked : props.value, props.onChange);
    return (
      <input
        type={type}
        className={cn(
          "file:text-foreground placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground dark:bg-input/30 border-input flex h-(--control-h-sm) w-full min-w-0 rounded-md border bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
          "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          "aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
          className,
        )}
        ref={ref}
        {...props}
        {...(shown === undefined ? {} : checkable ? { checked: Boolean(shown) } : { value: shown as typeof props.value })}
        data-slot="input"
      />
    );
  },
);

Input.displayName = "Input";

export { Input };
