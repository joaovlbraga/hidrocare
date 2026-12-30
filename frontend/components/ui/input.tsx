import { InputHTMLAttributes, forwardRef } from "react";
import { cn } from "@/lib/utils";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        "h-10 w-full rounded-lg border border-slate-300/90 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 shadow-[0_1px_1px_rgba(15,23,42,0.02)] transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hospital-600/25 focus-visible:border-hospital-600",
        "disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400",
        "aria-[invalid=true]:border-status-critical-solid aria-[invalid=true]:ring-status-critical-solid/25",
        className
      )}
      {...props}
    />
  )
);
Input.displayName = "Input";
