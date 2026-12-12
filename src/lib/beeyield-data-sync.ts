import { queryClient } from "@/components/QueryClientProvider";

export type BeeYieldDataScope = "all" | "apiaries" | "hives" | "harvests" | "batches";

export const BEEYIELD_DATA_UPDATED_EVENT = "beeyield:data-updated";

/**
 * Invalidate React Query caches and broadcast a window event so every tool
 * and page dropdown (Labels, Harvests, Inspections, Tasks, Sound Analysis,
 * Forage Zones, Hive Health, etc.) immediately reflects newly added or edited
 * user data.
 */
export function notifyBeeYieldDataUpdated(scope: BeeYieldDataScope = "all"): void {
  const invalidate = (key: readonly string[]) => {
    void queryClient.invalidateQueries({ queryKey: [...key] });
  };

  if (scope === "all" || scope === "apiaries") {
    invalidate(["apiaries"]);
    invalidate(["beeyield", "apiaries"]);
    invalidate(["apiary-live-weather"]);
    invalidate(["weather"]);
  }
  if (scope === "all" || scope === "hives") {
    invalidate(["hives"]);
    invalidate(["beeyield", "hives"]);
  }
  if (scope === "all" || scope === "harvests" || scope === "batches") {
    invalidate(["harvests"]);
    invalidate(["batches"]);
    invalidate(["beeyield", "harvests"]);
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(BEEYIELD_DATA_UPDATED_EVENT, { detail: { scope } }),
    );
  }
}

export function subscribeToBeeYieldDataUpdates(
  handler: (scope: BeeYieldDataScope) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const listener = (event: Event) => {
    const scope = ((event as CustomEvent)?.detail?.scope as BeeYieldDataScope) || "all";
    handler(scope);
  };
  window.addEventListener(BEEYIELD_DATA_UPDATED_EVENT, listener);
  return () => window.removeEventListener(BEEYIELD_DATA_UPDATED_EVENT, listener);
}
