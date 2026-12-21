import React from "react";
import { cn } from "@/lib/utils";

export interface ComparisonTableRow {
  feature: string;
  values: string[];
}

export interface ComparisonTableProps {
  id?: string;
  caption: string;
  subtext?: string;
  columns: string[];
  rows: ComparisonTableRow[];
  className?: string;
}

/**
 * Accessible, light-surface semantic HTML comparison table structured for
 * Answer Engine Optimization (AEO) featured snippets and mobile readability.
 */
export const ComparisonTable: React.FC<ComparisonTableProps> = ({
  id,
  caption,
  subtext,
  columns,
  rows,
  className,
}) => {
  const headingId = id ? `${id}-heading` : undefined;

  return (
    <div id={id} className={cn("w-full space-y-4", className)}>
      <div className="space-y-1.5">
        <h3
          id={headingId}
          className="text-xl sm:text-2xl font-bold text-neutral-900 tracking-tight leading-snug"
        >
          {caption}
        </h3>
        {subtext && (
          <p className="text-sm sm:text-base text-neutral-600 leading-relaxed max-w-3xl">
            {subtext}
          </p>
        )}
      </div>

      <div className="w-full overflow-x-auto rounded-2xl border border-neutral-200 bg-white shadow-sm">
        <table
          className="w-full min-w-[520px] text-left border-collapse"
          aria-labelledby={headingId}
        >
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="bg-[#F9F7F2] border-b border-neutral-200">
              {columns.map((col, idx) => (
                <th
                  key={`${col}-${idx}`}
                  scope="col"
                  className={cn(
                    "px-4 sm:px-6 py-3.5 sm:py-4 text-sm font-bold tracking-tight whitespace-nowrap",
                    idx === 0
                      ? "text-neutral-900 w-[26%]"
                      : idx === columns.length - 1
                        ? "text-[#1B9157]"
                        : "text-neutral-800",
                  )}
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIdx) => (
              <tr
                key={`${row.feature}-${rowIdx}`}
                className={cn(
                  "border-t border-neutral-200 transition-colors",
                  rowIdx % 2 === 0 ? "bg-white" : "bg-[#F9F7F2]",
                )}
              >
                <th
                  scope="row"
                  className="px-4 sm:px-6 py-4 text-sm font-semibold text-neutral-900 align-top leading-relaxed"
                >
                  {row.feature}
                </th>
                {row.values.map((value, valIdx) => (
                  <td
                    key={`${row.feature}-${valIdx}`}
                    className={cn(
                      "px-4 sm:px-6 py-4 text-sm align-top leading-relaxed",
                      valIdx === row.values.length - 1
                        ? "text-neutral-900 font-medium"
                        : "text-neutral-700",
                    )}
                  >
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default ComparisonTable;
