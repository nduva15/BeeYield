export interface WebMcpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  execute: (args: Record<string, unknown>) => Promise<unknown> | unknown;
}

interface ModelContextApi {
  registerTool: (tool: WebMcpToolDefinition) => void;
}

declare global {
  interface Navigator {
    modelContext?: ModelContextApi;
  }
}

const CROP_HIVES_PER_ACRE: Record<string, { hivesPerAcre: number; framesPerHive: number; notes: string }> = {
  mango: { hivesPerAcre: 1.5, framesPerHive: 8, notes: "Place colonies near blossoms at 10% bloom for Apple and Ngowe varieties." },
  citrus: { hivesPerAcre: 1.2, framesPerHive: 8, notes: "Strong foraging colonies improve fruit set and uniform sizing." },
  orange: { hivesPerAcre: 1.2, framesPerHive: 8, notes: "Strong foraging colonies improve fruit set and uniform sizing." },
  sunflower: { hivesPerAcre: 1.0, framesPerHive: 8, notes: "Typically 2-3 hives per hectare (~0.8-1.2 hives per acre) for optimal seed fill." },
  beans: { hivesPerAcre: 1.0, framesPerHive: 6, notes: "Increases pod set and uniform maturity across commercial bean fields." },
  avocado: { hivesPerAcre: 2.0, framesPerHive: 8, notes: "High pollination demand due to synchronous dichogamy flowering." },
  vegetables: { hivesPerAcre: 2.0, framesPerHive: 8, notes: "Specialty vegetables can require up to 5 hives per hectare (~2 hives per acre)." },
};

const VALID_PATHS = new Set([
  "/",
  "/pollination-services",
  "/precision-pollination",
  "/in-land-pollination",
  "/partners",
  "/crops-we-pollinate",
  "/pollination-request",
  "/honey",
  "/shop",
  "/traceability",
  "/diseases",
  "/blogs",
  "/media",
  "/about",
  "/team",
  "/impact",
  "/esg",
  "/technology",
  "/panda-miti",
  "/whatsapp",
  "/careers",
  "/contact",
  "/privacy",
  "/terms",
]);

function isValidBeeYieldPath(normalized: string): boolean {
  if (VALID_PATHS.has(normalized)) return true;
  return /^\/(crops|diseases|blogs)\/[a-z0-9-]+$/i.test(normalized);
}

let registered = false;

export function registerWebMcpTools(): void {
  if (registered || typeof navigator === "undefined") return;
  const modelContext = navigator.modelContext;
  if (!modelContext || typeof modelContext.registerTool !== "function") return;

  registered = true;

  const tools: WebMcpToolDefinition[] = [
    {
      name: "get_beeyield_info",
      description:
        "Get structured information about BeeYield, including precision pollination services, crops pollinated, traceable honey, location, and contact details.",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: async () => ({
        name: "BeeYield",
        tagline: "Your Partner in Pollination & Traceable Honey",
        website: "https://www.beeyield.com",
        location: "Kibwezi Farm, Kibwezi, Makueni County, Kenya",
        serviceArea: ["Kenya", "East Africa"],
        contact: {
          email: "info@beeyield.com",
          telephone: "+254 742 004 187",
          contactPage: "https://www.beeyield.com/contact",
        },
        services: [
          "Precision Pollination (frames-per-acre model)",
          "In-Land Pollination Field Placement",
          "In-Hive IoT Colony Health & Acoustic Monitoring",
          "Traceable Raw Kenyan Honey",
        ],
        cropsPollinated: ["Mangoes (Apple, Ngowe)", "Citrus / Oranges", "Sunflowers", "Beans", "Avocados", "Vegetables"],
      }),
    },
    {
      name: "estimate_hives_for_crop",
      description:
        "Estimate recommended bee hives and active bee frames for a farm using BeeYield's frames-per-acre pollination model.",
      inputSchema: {
        type: "object",
        properties: {
          crop: {
            type: "string",
            description: "Crop type (e.g. mango, citrus, sunflower, beans, avocado, vegetables)",
          },
          acres: {
            type: "number",
            description: "Farm area in acres (positive number)",
            minimum: 0.1,
          },
        },
        required: ["crop", "acres"],
      },
      execute: async (args) => {
        const cropInput = String(args.crop ?? "").trim().toLowerCase();
        const acres = Number(args.acres);
        if (!cropInput || !Number.isFinite(acres) || acres <= 0) {
          return { error: "Please provide a valid crop name and positive acres value." };
        }
        const matchedKey = Object.keys(CROP_HIVES_PER_ACRE).find((k) => cropInput.includes(k));
        const profile = matchedKey
          ? CROP_HIVES_PER_ACRE[matchedKey]
          : { hivesPerAcre: 1.5, framesPerHive: 8, notes: "Baseline commercial estimate; contact BeeYield for a field-specific assessment." };
        const recommendedHives = Math.max(1, Math.ceil(acres * profile.hivesPerAcre));
        const recommendedFrames = recommendedHives * profile.framesPerHive;
        return {
          crop: cropInput,
          acres,
          recommendedHives,
          recommendedFrames,
          framesPerHive: profile.framesPerHive,
          notes: profile.notes,
          requestUrl: "https://www.beeyield.com/pollination-request",
        };
      },
    },
    {
      name: "verify_honey_batch",
      description:
        "Verify a BeeYield honey jar batch code (for example BEE-2026-01-0401) to retrieve apiary origin, harvest date, and traceability status.",
      inputSchema: {
        type: "object",
        properties: {
          batch_code: {
            type: "string",
            description: "Batch code printed on the BeeYield honey jar label",
          },
        },
        required: ["batch_code"],
      },
      execute: async (args) => {
        const batchCode = String(args.batch_code ?? "").trim();
        if (!batchCode) {
          return { error: "batch_code is required" };
        }
        const response = await fetch(`/api/v1/traceability/code/${encodeURIComponent(batchCode)}`);
        if (!response.ok) {
          return {
            batch_code: batchCode,
            verified: false,
            status: response.status,
            message: "Batch code not found in public traceability registry.",
          };
        }
        return response.json();
      },
    },
    {
      name: "navigate_beeyield",
      description:
        "Navigate the browser to a BeeYield page such as /pollination-services, /precision-pollination, /technology, /whatsapp, /honey, /shop, /traceability, /blogs, /crops/mangoes, /diseases/varroa-destructor, /about, /contact, /privacy, or /terms.",
      inputSchema: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Relative path on beeyield.com starting with /",
          },
        },
        required: ["path"],
      },
      execute: async (args) => {
        const rawPath = String(args.path ?? "/").trim();
        const normalized = rawPath.startsWith("/") ? rawPath.replace(/\/+$/, "") || "/" : `/${rawPath}`;
        if (!isValidBeeYieldPath(normalized)) {
          return { error: `Unknown path: ${normalized}`, validPaths: Array.from(VALID_PATHS) };
        }
        if (typeof window !== "undefined") {
          window.history.pushState({}, "", normalized);
          window.dispatchEvent(new PopStateEvent("popstate"));
        }
        return { navigated: true, path: normalized };
      },
    },
  ];

  for (const tool of tools) {
    try {
      modelContext.registerTool(tool);
    } catch (err) {
      console.warn(`[WebMCP] Failed to register tool ${tool.name}:`, err);
    }
  }
}

export const registerBeeYieldWebMCPTools = registerWebMcpTools;
