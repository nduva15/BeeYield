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

/**
 * Builds a structured, action-oriented prompt so clicking any BeeYield Dashboard
 * notification automatically runs in CEBA AI and guides the user step-by-step.
 */
export function buildNotificationCebaPrompt(input: NotificationPromptInput): string {
  const title = (input.title || "Dashboard Alert").trim();
  const message = (input.message || "").trim();
  const details = (input.details || "").trim();
  const severity = (input.severity || "info").toUpperCase();
  const metaParts: string[] = [`Severity: ${severity}`];
  if (input.category) metaParts.push(`Category: ${input.category}`);
  if (input.hiveLabel) metaParts.push(`Hive: ${input.hiveLabel}`);
  if (input.metric) metaParts.push(`Metric: ${input.metric}`);

  const lines = [
    `I clicked this BeeYield notification and need your help acting on it right now:`,
    `- **Notification**: ${title}`,
    `- **Context**: ${metaParts.join(" · ")}`,
  ];

  if (message) {
    lines.push(`- **Alert Message**: ${message}`);
  }
  if (details && details !== message) {
    lines.push(`- **Full Briefing**: ${details.slice(0, 900)}`);
  }

  lines.push(
    "",
    "Please help me take action:",
    "1. Briefly explain what this notification means for my colonies right now.",
    "2. Give me a clear, prioritized step-by-step checklist of what is advised to do today.",
    "3. Suggest the exact BeeYield Dashboard tools or checks to run next (e.g., Inspections, Sound Analysis, Feeding Schedule, Hive Health, Tasks) and guide me through Step 1."
  );

  return lines.join("\n");
}
