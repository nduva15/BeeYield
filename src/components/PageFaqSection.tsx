import React from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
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
 * Reusable accessible FAQ accordion mirrored 1:1 with <SEO faqs={faqs} />
 * so Google Rich Results and AI Overviews always validate visible Q&A parity.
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
      className={cn("py-14 sm:py-20 bg-[#F9F7F2] border-t border-amber-200/40", className)}
    >
      <div className="container mx-auto px-4 max-w-4xl">
        <div className="text-center mb-10">
          <h2
            id={`${id}-heading`}
            className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900"
          >
            {heading}
          </h2>
          {subheading && (
            <p className="mt-2 text-sm sm:text-base text-muted-foreground max-w-2xl mx-auto">
              {subheading}
            </p>
          )}
        </div>

        <Accordion type="single" collapsible className="space-y-3">
          {faqs.map((faq, idx) => (
            <AccordionItem
              key={`${id}-item-${idx}`}
              value={`${id}-item-${idx}`}
              className="rounded-xl border border-amber-200/60 bg-white px-5 shadow-xs"
            >
              <AccordionTrigger className="text-left text-sm sm:text-base font-semibold text-neutral-900 hover:text-emerald-700 hover:no-underline py-4">
                {faq.question}
              </AccordionTrigger>
              <AccordionContent
                data-aeo-summary="true"
                className="text-sm sm:text-[15px] leading-relaxed text-neutral-700 pb-4"
              >
                {faq.answer}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}

export default PageFaqSection;
