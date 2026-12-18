export interface NotificationPromptInput {
  title?: string;
  message: string;
  details?: string;
  severity?: string;
  category?: string;
  hiveLabel?: string;
  metric?: string;
  createdAt?: string;
}

export interface NotificationDirectAction {
  tab: string;
  label: string;
  hint: string;
}

/**
 * Resolves the most relevant BeeYield Dashboard destination for a notification
 * so users can act directly in one click instead of being dropped into a canned chat prompt.
 */
export function resolveNotificationAction(input: NotificationPromptInput): NotificationDirectAction {
  const haystack = `${input.title || ""} ${input.message || ""} ${input.category || ""} ${input.metric || ""}`.toLowerCase();

  if (haystack.includes("coordinate") || haystack.includes("location") || haystack.includes("gps")) {
    return {
      tab: "places",
      label: "Add Apiary Coordinates",
      hint: "Open My Apiaries to pin GPS coordinates for live wind & weather.",
    };
  }

  if (haystack.includes("bloom") || haystack.includes("spray") || haystack.includes("pesticide")) {
    return {
      tab: "bloom-phenology",
      label: "Open Bloom Calendar",
      hint: "Review regional bloom timing and spray-safety windows.",
    };
  }

  if (haystack.includes("sound") || haystack.includes("acoustic") || haystack.includes("piping") || haystack.includes("swarm")) {
    return {
      tab: "sound-analysis",
      label: "Run Sound Analysis",
      hint: "Check hive audio patterns for swarming or queen stress.",
    };
  }

  if (
    haystack.includes("beevision") ||
    haystack.includes("framesense") ||
    haystack.includes("comb photo") ||
    haystack.includes("image analysis") ||
    haystack.includes("varroa") ||
    haystack.includes("mite") ||
    haystack.includes("brood solidity") ||
    haystack.includes("spotty brood") ||
    haystack.includes("foulbrood")
  ) {
    return {
      tab: "beevision-lab",
      label: "Open Image Analysis",
      hint: "Inspect BeeVision comb scan findings and verify Varroa/brood overlays.",
    };
  }

  if (haystack.includes("weather") || haystack.includes("wind") || haystack.includes("rain") || haystack.includes("flight")) {
    return {
      tab: "flight-map",
      label: "View Flight Forecast",
      hint: "Inspect hourly flight windows and apiary weather conditions.",
    };
  }

  if (haystack.includes("temp") || haystack.includes("sensor") || haystack.includes("threshold") || haystack.includes("hive")) {
    return {
      tab: "hive-health",
      label: "Inspect Hive Health",
      hint: "Review colony vitals, brood temperature, and recent sensor readings.",
    };
  }

  return {
    tab: "places",
    label: "Open My Apiaries",
    hint: "View your apiaries, hives, and field telemetry.",
  };
}

/**
 * Builds a concise, natural single-sentence follow-up question for Ceba AI
 * (only used when the user explicitly clicks "Ask Ceba AI").
 */
export function buildNotificationCebaPrompt(input: NotificationPromptInput): string {
  const cleanTitle = (input.title || "Apiary alert")
    .replace(/\b1\s+Apiaries\b/gi, "1 Apiary")
    .replace(/\b1\s+Hives\b/gi, "1 Hive")
    .trim();
  const cleanMsg = (input.message || "")
    .replace(/\b1\s+apiaries\b/gi, "1 apiary")
    .replace(/\b1\s+hives\b/gi, "1 hive")
    .trim();

  if (input.hiveLabel) {
    const context = cleanMsg || cleanTitle;
    return `Hive ${input.hiveLabel} flagged "${context}". What should I check first?`;
  }

  if (cleanMsg && cleanMsg.toLowerCase() !== cleanTitle.toLowerCase()) {
    return `Regarding "${cleanTitle}" (${cleanMsg}), what should I prioritize today?`;
  }

  return `Regarding "${cleanTitle}", what should I prioritize today?`;
}

/**
 * Parses numbered directive lines from a legacy or current markdownReport so the
 * notification detail drawer can display clean, readable action bullets.
 */
export function extractNotificationDirectives(
  directives?: string[],
  markdownReport?: string
): string[] {
  if (Array.isArray(directives) && directives.length > 0) {
    return directives.map((d) => d.trim()).filter(Boolean);
  }
  if (!markdownReport) return [];

  const lines = markdownReport.split(/\r?\n/);
  const extracted: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    const match = line.match(/^\d+\.\s+(.+)$/);
    if (match?.[1]) {
      extracted.push(match[1].replace(/\*\*/g, "").trim());
    } else if (line.startsWith("- **Spray Safety") || line.startsWith("- **Stocking Rate") || line.startsWith("- **Key Crops")) {
      extracted.push(line.replace(/^-\s*/, "").replace(/\*\*/g, "").trim());
    }
  }
  return extracted.slice(0, 5);
}
