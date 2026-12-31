import React from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export const FORM_INPUT_CLASS =
  "h-11 rounded-xl border-neutral-200 bg-neutral-50/60 focus:bg-white focus:border-beeyield-green focus:ring-2 focus:ring-beeyield-green/15 text-sm transition-all";

export const FORM_TEXTAREA_CLASS =
  "min-h-[120px] rounded-xl border-neutral-200 bg-neutral-50/60 focus:bg-white focus:border-beeyield-green focus:ring-2 focus:ring-beeyield-green/15 text-sm p-3.5 transition-all resize-y";

export const FORM_LABEL_CLASS = "text-xs font-semibold text-neutral-700 block";

export const FORM_CARD_CLASS =
  "rounded-3xl border border-neutral-200/80 bg-white shadow-[0_20px_50px_rgba(0,0,0,0.05)] overflow-hidden";

export const FORM_SUBMIT_BUTTON_CLASS =
  "w-full h-11 rounded-xl bg-beeyield-green hover:bg-beeyield-green-dark text-white font-semibold text-sm shadow-md shadow-beeyield-green/20 transition-all";

export interface FormSuccessStateProps {
  title: string;
  description: React.ReactNode;
  actionLabel?: string;
  onReset: () => void;
  className?: string;
  children?: React.ReactNode;
}

export const FormSuccessState: React.FC<FormSuccessStateProps> = ({
  title,
  description,
  actionLabel = "Submit Another",
  onReset,
  className = "",
  children,
}) => {
  return (
    <div
      className={`text-center py-10 px-4 space-y-4 animate-in fade-in zoom-in-95 duration-300 ${className}`}
    >
      <div className="mx-auto w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200/70 flex items-center justify-center">
        <CheckCircle2 className="h-7 w-7 text-beeyield-green" />
      </div>
      <div className="space-y-2">
        <h3 className="text-2xl font-bold text-neutral-900 tracking-tight">
          {title}
        </h3>
        <p className="text-sm text-neutral-600 max-w-md mx-auto leading-relaxed">
          {description}
        </p>
      </div>
      {children}
      <div className="pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={onReset}
          className="h-10 rounded-xl border-neutral-300 text-neutral-800 hover:border-beeyield-green hover:text-beeyield-green font-semibold px-5"
        >
          {actionLabel}
        </Button>
      </div>
    </div>
  );
};
