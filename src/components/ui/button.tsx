import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import { triggerHapticFeedback } from "@/lib/haptic";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold ring-offset-background transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 max-w-full select-none",
  {
    variants: {
      variant: {
        default: "bg-beeyield-green text-white shadow-sm shadow-beeyield-green/20 hover:bg-beeyield-green-dark",
        destructive: "bg-beeyield-orange text-white hover:bg-beeyield-orange/90",
        outline: "border border-beeyield-green/20 bg-white text-beeyield-green hover:bg-beeyield-cream/50 hover:border-beeyield-green/35",
        secondary: "bg-beeyield-gold text-beeyield-green shadow-sm shadow-beeyield-gold/15 hover:bg-beeyield-gold/90",
        ghost: "text-beeyield-green/80 hover:bg-beeyield-cream/50 hover:text-beeyield-green",
        link: "text-beeyield-green underline-offset-4 hover:underline",
      },
      size: {
        default: "h-11 min-h-[44px] px-5 py-2 text-sm",
        sm: "h-10 min-h-[40px] rounded-xl px-4 text-xs",
        lg: "h-12 min-h-[48px] rounded-xl px-6 text-sm sm:text-[15px]",
        icon: "h-11 w-11 rounded-xl",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
  VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, onClick, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";

    const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
      try {
        triggerHapticFeedback(10);
      } catch {
        /* ignore */
      }

      onClick?.(e);
    };

    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        onClick={handleClick}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
