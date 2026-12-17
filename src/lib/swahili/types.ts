/**
 * Shared types for BeeYield's modular Kamusi ya Kiswahili Sanifu translation system.
 */

export interface SwahiliPatternRule {
  regex: RegExp;
  replace: (match: RegExpMatchArray) => string;
}

export interface SwahiliKamusiModule {
  /** Exact English UI phrase -> natural, farmer-friendly Kamusi ya Kiswahili Sanifu */
  phrases: Record<string, string>;
  /** Dynamic templates with numbers/variables (e.g. "12 hives monitored", "Day 45") */
  patterns: SwahiliPatternRule[];
}
