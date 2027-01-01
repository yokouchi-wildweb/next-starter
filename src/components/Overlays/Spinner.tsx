// src/components/Overlays/Spinner.tsx
//
// 回る印。Loading と別の単位なのは、Button がこれを読み、Loading の LoadPendingNotice が Button を読むため(1 つの単位だと輪になる)。
// 画面からは今までどおり @/components/Overlays/Loading で読む

import {
  Loader2Icon,
  LoaderCircleIcon,
  LoaderIcon,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";

const SPINNER_ICONS = {
  default: Loader2Icon,
  ring: LoaderIcon,
  circle: LoaderCircleIcon,
} satisfies Record<string, LucideIcon>;

export type SpinnerVariant = keyof typeof SPINNER_ICONS;

type SpinnerProps = {
  className?: string;
  variant?: SpinnerVariant;
};

export function Spinner({ className, variant = "default" }: SpinnerProps) {
  const Icon = SPINNER_ICONS[variant];

  return <Icon className={cn("animate-spin", className)} />;
}
