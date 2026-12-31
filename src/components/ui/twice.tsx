"use client";

import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

/** A button for things that can't be undone. The first press asks, the second does it. */
export function Twice({ ask, onConfirm, children, className, sure = true, ...props }: Omit<ComponentProps<typeof Button>, "onClick"> & { ask: string; onConfirm: () => void; children: ReactNode; /** When nothing would be lost, one press is enough. */ sure?: boolean }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(timer);
  }, [armed]);
  return <Button {...props} className={cn(className, armed && "bg-rose text-white hover:bg-rose hover:text-white")} onClick={() => (armed || !sure ? onConfirm() : setArmed(true))}>{armed ? ask : children}</Button>;
}
