import { createContext, useContext, useEffect, useMemo, useState, useCallback } from "react"
import { useLocation } from "react-router-dom"
import { beeyieldService } from "@/services/beeyieldService"

export type ThemeMode = "light" | "dark" | "sunlight";

const DARK_MODE_ALLOWED_PREFIXES = [
    "/admin",
    "/beeyield-dashboard",
    "/ceba",
];

function isPublicFrontendRoute(pathname: string): boolean {
    const normalized = (pathname || "/").toLowerCase();
    return !DARK_MODE_ALLOWED_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

type ThemeState = {
    theme: ThemeMode;
    setTheme: (theme: ThemeMode) => void;
    isSunlightMode: boolean;
    toggleSunlightMode: () => void;
}

const initialState: ThemeState = {
    theme: "light",
    setTheme: () => null,
    isSunlightMode: false,
    toggleSunlightMode: () => null,
}

const ThemeContext = createContext<ThemeState>(initialState)

type ThemeProviderProps = {
    children: React.ReactNode
    defaultTheme?: string
    storageKey?: string
}

export function ThemeProvider({ children }: ThemeProviderProps) {
    const storageKey = "beeyield_theme_v1";
    const location = useLocation();
    const isPublicRoute = isPublicFrontendRoute(location.pathname);

    const [theme, setThemeState] = useState<ThemeMode>(() => {
        const saved = window.localStorage.getItem(storageKey);
        if (saved === "sunlight" || saved === "dark") {
            window.localStorage.setItem(storageKey, "light");
        }
        return "light";
    });

    // Public frontend pages (Home, Honey, Shop, Our Story, etc.) are strictly light-only.
    // Dark mode is only ever applied on internal dashboard/admin routes if explicitly toggled.
    const effectiveTheme: ThemeMode = isPublicRoute ? "light" : theme;

    useEffect(() => {
        const root = window.document.documentElement;
        const body = window.document.body;
        root.classList.remove("dark", "light", "sunlight");
        root.classList.add(effectiveTheme);
        root.setAttribute("data-theme", effectiveTheme);

        if (effectiveTheme === "dark") {
            root.style.colorScheme = "dark";
            root.style.backgroundColor = "#14110f";
            if (body) {
                body.style.colorScheme = "dark";
                body.style.backgroundColor = "#14110f";
            }
        } else {
            root.style.colorScheme = "light only";
            root.style.backgroundColor = "#F9F7F2";
            if (body) {
                body.style.colorScheme = "light only";
                body.style.backgroundColor = "#F9F7F2";
            }
        }

        window.localStorage.setItem(storageKey, effectiveTheme);
    }, [effectiveTheme]);

    const setTheme = useCallback((next: ThemeMode) => {
        const safeNext: ThemeMode = isPublicRoute ? "light" : next;
        setThemeState(safeNext);
        void beeyieldService.updateUserMetadata({ theme: safeNext });
    }, [isPublicRoute]);

    const toggleSunlightMode = useCallback(() => {
        if (isPublicRoute) return;
        setThemeState((prev) => {
            const next = prev === "sunlight" ? "light" : "sunlight";
            void beeyieldService.updateUserMetadata({ theme: next });
            return next;
        });
    }, [isPublicRoute]);

    const value = useMemo(() => ({
        theme: effectiveTheme,
        setTheme,
        isSunlightMode: effectiveTheme === "sunlight",
        toggleSunlightMode
    }), [effectiveTheme, setTheme, toggleSunlightMode]);

    return (
        <ThemeContext.Provider value={value}>
            {children}
        </ThemeContext.Provider>
    )
}

export const useTheme = () => {
    const context = useContext(ThemeContext)
    if (context === undefined)
        throw new Error("useTheme must be used within a ThemeProvider")
    return context
}
