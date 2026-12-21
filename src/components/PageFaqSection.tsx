import { ChevronDown } from "lucide-react";
import type { SEOFaqItem } from "@/components/SEO";
import { cn } from "@/lib/utils";

export interface PageFaqSectionProps {
  id?: string;
  heading?: string;
  subheading?: string;
  faqs: SEOFaqItem[];
  className?: string;
}

/**
 * Reusable accessible FAQ section mirrored 1:1 with <SEO faqs={faqs} />.
 * Uses native HTML5 <details>/<summary> so every FAQ answer remains in the DOM
 * for Google Rich Results, AI Overviews, and healthy text-to-HTML ratios without
 * Radix Accordion wrapper bloat.
 */
export function PageFaqSection({
  id = "faq",
  heading = "Frequently Asked Questions",
  subheading,
  faqs,
  className,
}: PageFaqSectionProps) {
  if (!faqs || faqs.length === 0) return null;

  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className={cn("py-12 sm:py-20 bg-[#F9F7F2] border-t border-amber-200/40 overflow-x-clip", className)}
    >
      <div className="container mx-auto px-4 sm:px-6 max-w-4xl">
        <div className="text-center mb-8 sm:mb-10">
          <h2
            id={`${id}-heading`}
            className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900"
          >
            {heading}
          </h2>
          {subheading && (
            <p className="mt-2.5 text-sm sm:text-base text-neutral-600 max-w-2xl mx-auto leading-relaxed">
              {subheading}
            </p>
          )}
        </div>

        <div className="space-y-3">
          {faqs.map((faq, idx) => (
            <details
              key={`${id}-item-${idx}`}
              open={idx === 0}
              className="group rounded-xl border border-amber-200/60 bg-white px-4 sm:px-5 shadow-xs min-w-0"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between text-left text-sm sm:text-base font-semibold text-neutral-900 hover:text-emerald-700 py-4 gap-3 min-h-[48px]">
                <span>{faq.question}</span>
                <ChevronDown
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-neutral-500 transition-transform duration-200 group-open:rotate-180"
                />
              </summary>
              <p
                data-aeo-summary="true"
                className="text-sm sm:text-[15px] leading-relaxed text-neutral-700 pb-4 pt-1 break-words"
              >
                {faq.answer}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export default PageFaqSection;
