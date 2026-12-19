import React from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Home } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SEOBreadcrumb } from "@/components/SEO";

export interface BreadcrumbsProps {
  items: SEOBreadcrumb[];
  className?: string;
}

/**
 * Semantic, accessible breadcrumb trail mirrored 1:1 with BreadcrumbList JSON-LD
 * emitted by <SEO breadcrumbs={items} />.
 */
export function Breadcrumbs({ items, className }: BreadcrumbsProps) {
  if (!items || items.length === 0) return null;

  return (
    <nav
      aria-label="Breadcrumb"
      className={cn(
        "w-full overflow-x-auto text-xs sm:text-sm text-muted-foreground",
        className
      )}
    >
      <ol className="flex items-center gap-1.5 whitespace-nowrap py-1">
        {items.map((item, idx) => {
          const isFirst = idx === 0;
          const isLast = idx === items.length - 1;
          return (
            <li key={`${item.path}-${idx}`} className="inline-flex items-center gap-1.5">
              {idx > 0 && (
                <ChevronRight
                  className="h-3.5 w-3.5 shrink-0 opacity-50"
                  aria-hidden="true"
                />
              )}
              {isLast ? (
                <span
                  aria-current="page"
                  className="font-medium text-foreground truncate max-w-[220px] sm:max-w-[360px]"
                  title={item.name}
                >
                  {item.name}
                </span>
              ) : (
                <Link
                  to={item.path}
                  className="inline-flex items-center gap-1 hover:text-primary transition-colors py-1"
                >
                  {isFirst && <Home className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  <span>{item.name}</span>
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export default Breadcrumbs;
