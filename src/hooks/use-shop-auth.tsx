import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabaseShop, isDedicatedShopBackendConfigured } from "@/lib/supabase";
import { notifySignupEmails } from "@/lib/signupNotifications";
import {
  getEmailVerificationRedirectUrl,
  isEmailNotConfirmedError,
  isEmailVerifiedUser,
  requestBackendVerificationEmail,
  UNVERIFIED_SIGNIN_MESSAGE,
} from "@/lib/emailVerification";
import { toast } from "sonner";

export interface ShopCustomerAddress {
  street: string;
  apartment?: string;
  city: string;
  county: string;
  postal_code?: string;
}

export interface ShopCustomerProfile {
  id: string;
  email: string | null;
  full_name: string;
  phone: string;
  role: "customer" | "wholesale" | "store_admin";
  avatar_url?: string | null;
  shipping_address?: ShopCustomerAddress;
  company_name?: string;
  total_orders_count?: number;
  created_at?: string;
}

interface ShopAuthContextType {
  shopUser: ShopCustomerProfile | null;
  shopSession: Session | null;
  loading: boolean;
  isShopAuthenticated: boolean;
  isDedicatedBackend: boolean;
  signIn: (credentials: { email: string; password: string }) => Promise<{ success: boolean; error?: string; emailNotConfirmed?: boolean; email?: string }>;
  signUp: (params: {
    email: string;
    password: string;
    full_name: string;
    phone: string;
    street?: string;
    city?: string;
    county?: string;
    role?: "customer" | "wholesale";
  }) => Promise<{ success: boolean; error?: string; requiresEmailVerification?: boolean; alreadyExists?: boolean; email?: string }>;
  signOut: () => Promise<void>;
  signInDemoCustomer: (type?: "retail" | "wholesale" | "manager") => void;
  updateProfile: (data: Partial<ShopCustomerProfile>) => Promise<boolean>;
  refreshShopUser: () => Promise<void>;
}

const STORAGE_KEY_SHOP_USER = "shop_local_user";
const STORAGE_KEY_SHOP_ACCOUNTS = "shop_registered_accounts";

const DEMO_ACCOUNTS: Record<string, ShopCustomerProfile> = {};

const getStoredShopCustomer = (): ShopCustomerProfile | null => {
  try {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem(STORAGE_KEY_SHOP_USER);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (
          parsed?.id?.includes("timothy_store") ||
          parsed?.id?.includes("grace_wanjiku") ||
          parsed?.id?.includes("kenya_organics")
        ) {
          localStorage.removeItem(STORAGE_KEY_SHOP_USER);
          return null;
        }
        return parsed;
      }
    }
  } catch (e) {
    console.warn("Failed to parse stored shop customer:", e);
  }
  return null;
};

export const defaultShopAuthContext: ShopAuthContextType = {
  shopUser: null,
  shopSession: null,
  loading: false,
  isShopAuthenticated: false,
  isDedicatedBackend: isDedicatedShopBackendConfigured,
  signIn: async () => ({ success: false, error: "Shop auth provider not active" }),
  signUp: async () => ({ success: false, error: "Shop auth provider not active" }),
  signOut: async () => {
    try {
      if (typeof window !== "undefined") {
        localStorage.removeItem(STORAGE_KEY_SHOP_USER);
      }
      if (supabaseShop) {
        await supabaseShop.auth.signOut();
      }
    } catch {}
  },
  signInDemoCustomer: () => {},
  updateProfile: async (data: Partial<ShopCustomerProfile>) => {
    try {
      if (typeof window !== "undefined") {
        const stored = localStorage.getItem(STORAGE_KEY_SHOP_USER);
        if (stored) {
          const current = JSON.parse(stored);
          const updated = { ...current, ...data };
          localStorage.setItem(STORAGE_KEY_SHOP_USER, JSON.stringify(updated));
          return true;
        }
      }
    } catch {}
    return false;
  },
  refreshShopUser: async () => {},
};

export const ShopAuthContext = createContext<ShopAuthContextType>(defaultShopAuthContext);

export function ShopAuthProvider({ children }: { children: ReactNode }) {
  const [shopSession, setShopSession] = useState<Session | null>(null);
  const [shopUser, setShopUser] = useState<ShopCustomerProfile | null>(() => getStoredShopCustomer());
  const [loading, setLoading] = useState(true);

  const buildCustomerProfileFromUser = useCallback((user: User) => {
    const meta = user.user_metadata || {};
    const profile: ShopCustomerProfile = {
      id: user.id,
      email: user.email || null,
      full_name: meta.full_name || meta.name || user.email?.split("@")[0] || "Shop Customer",
      phone: meta.phone || "",
      role: meta.role || "customer",
      avatar_url: meta.avatar_url || null,
      shipping_address: meta.shipping_address || (meta.city ? {
        street: meta.street || "",
        apartment: meta.apartment || "",
        city: meta.city || "Nairobi",
        county: meta.county || "Nairobi",
        postal_code: meta.postal_code || "",
      } : undefined),
      company_name: meta.company_name,
      created_at: user.created_at,
    };

    setShopUser(profile);
    try {
      localStorage.setItem(STORAGE_KEY_SHOP_USER, JSON.stringify(profile));
    } catch {}
  }, []);

  // Sync Supabase Shop session on mount and auth changes
  useEffect(() => {
    if (!supabaseShop) {
      setLoading(false);
      return;
    }

    // 1. Get initial session from Supabase Shop client
    supabaseShop.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (session?.user) {
          if (isEmailVerifiedUser(session.user)) {
            setShopSession(session);
            buildCustomerProfileFromUser(session.user);
          } else {
            void supabaseShop.auth.signOut({ scope: "local" }).catch(() => {});
            setShopSession(null);
            setShopUser(null);
          }
        }
      })
      .catch((err) => {
        console.warn("Shop Supabase getSession error:", err);
      })
      .finally(() => {
        setLoading(false);
      });

    // 2. Listen to Shop Supabase auth state changes
    const { data: { subscription } } = supabaseShop.auth.onAuthStateChange(
      async (_event, session) => {
        if (session?.user && !isEmailVerifiedUser(session.user)) {
          setShopSession(null);
          setShopUser(null);
          setLoading(false);
          return;
        }
        setShopSession(session);
        if (session?.user) {
          buildCustomerProfileFromUser(session.user);
        } else {
          // Check if local shop user exists
          try {
            const stored = localStorage.getItem(STORAGE_KEY_SHOP_USER);
            if (!stored) {
              setShopUser(null);
            }
          } catch {
            setShopUser(null);
          }
        }
        setLoading(false);
      }
    );

    return () => {
      subscription.unsubscribe();
    };
  }, [buildCustomerProfileFromUser]);

  const signIn = async ({ email, password }: { email: string; password: string }): Promise<{ success: boolean; error?: string; emailNotConfirmed?: boolean; email?: string }> => {
    setLoading(true);
    try {
      const cleanEmail = email.trim().toLowerCase();

      // 1. Try Supabase Shop Auth
      if (supabaseShop) {
        try {
          const { data, error } = await supabaseShop.auth.signInWithPassword({
            email: cleanEmail,
            password,
          });

          if (!error && data.user) {
            if (!isEmailVerifiedUser(data.user)) {
              await supabaseShop.auth.signOut().catch(() => {});
              try {
                localStorage.removeItem(STORAGE_KEY_SHOP_USER);
              } catch {}
              setShopSession(null);
              setShopUser(null);
              setLoading(false);
              return {
                success: false,
                emailNotConfirmed: true,
                email: cleanEmail,
                error: UNVERIFIED_SIGNIN_MESSAGE,
              };
            }
            setShopSession(data.session);
            buildCustomerProfileFromUser(data.user);
            setLoading(false);
            return { success: true };
          }

          if (error && isEmailNotConfirmedError(error)) {
            setLoading(false);
            return {
              success: false,
              emailNotConfirmed: true,
              email: cleanEmail,
              error: UNVERIFIED_SIGNIN_MESSAGE,
            };
          }

          if (error) {
            setLoading(false);
            return { success: false, error: error.message };
          }
        } catch (sbErr: any) {
          console.warn("Supabase Shop login error:", sbErr);
        }
      }

      setLoading(false);
      return { success: false, error: "Invalid email or password for Shop account." };
    } catch (e: any) {
      setLoading(false);
      return { success: false, error: e?.message || "Failed to sign in to Shop." };
    }
  };

  const signUp = async (params: {
    email: string;
    password: string;
    full_name: string;
    phone: string;
    street?: string;
    city?: string;
    county?: string;
    role?: "customer" | "wholesale";
  }): Promise<{ success: boolean; error?: string; requiresEmailVerification?: boolean; alreadyExists?: boolean; email?: string }> => {
    setLoading(true);
    try {
      const cleanEmail = params.email.trim().toLowerCase();
      const newUserId = `shop_usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

      const shipping_address: ShopCustomerAddress = {
        street: params.street || "Main Street",
        city: params.city || "Nairobi",
        county: params.county || "Nairobi",
      };

      const newProfile: ShopCustomerProfile = {
        id: newUserId,
        email: cleanEmail,
        full_name: params.full_name.trim(),
        phone: params.phone.trim(),
        role: params.role || "customer",
        avatar_url: `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(params.full_name)}&backgroundColor=d97706,059669`,
        shipping_address,
        created_at: new Date().toISOString(),
      };

      // 1. Register on Supabase Shop Auth with email verification enforced
      if (!supabaseShop) {
        setLoading(false);
        return { success: false, error: "Shop authentication service is not configured." };
      }

      const { data, error } = await supabaseShop.auth.signUp({
        email: cleanEmail,
        password: params.password,
        options: {
          emailRedirectTo: getEmailVerificationRedirectUrl("shop", "/shop-dashboard"),
          data: {
            full_name: newProfile.full_name,
            phone: newProfile.phone,
            role: newProfile.role,
            avatar_url: newProfile.avatar_url,
            shipping_address,
            street: params.street,
            city: params.city,
            county: params.county,
            auth_backend: "shop",
            shop_active: true,
          },
        },
      });

      if (error) {
        setLoading(false);
        return { success: false, error: error.message };
      }

      if (!data.user) {
        setLoading(false);
        return { success: false, error: "Account creation failed. Please try again." };
      }

      if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setLoading(false);
        return {
          success: false,
          alreadyExists: true,
          email: cleanEmail,
          error: "An account with this email already exists. Please sign in instead.",
        };
      }

      newProfile.id = data.user.id;

      let requiresEmailVerification = !data.session || !isEmailVerifiedUser(data.user);

      if (!requiresEmailVerification && data.session) {
        const verifyDispatch = await requestBackendVerificationEmail({
          accessToken: data.session.access_token,
          email: cleanEmail,
          fullName: newProfile.full_name,
          backend: "shop",
          returnTo: "/shop-dashboard",
        });
        if (verifyDispatch.verificationRequired) {
          requiresEmailVerification = true;
          await supabaseShop.auth.signOut().catch(() => {});
        }
      } else if (data.session) {
        await supabaseShop.auth.signOut().catch(() => {});
      }

      void notifySignupEmails({
        email: cleanEmail,
        fullName: newProfile.full_name,
        phone: newProfile.phone,
        country: params.county || "Kenya",
        source: "shop",
        emailConfirmed: !requiresEmailVerification,
      });

      if (requiresEmailVerification) {
        setShopSession(null);
        setShopUser(null);
        try {
          localStorage.removeItem(STORAGE_KEY_SHOP_USER);
        } catch {}
        setLoading(false);
        return {
          success: true,
          requiresEmailVerification: true,
          email: cleanEmail,
        };
      }

      if (data.session) {
        setShopSession(data.session);
      }
      setShopUser(newProfile);
      try {
        localStorage.setItem(STORAGE_KEY_SHOP_USER, JSON.stringify(newProfile));
      } catch {}

      setLoading(false);
      return { success: true, requiresEmailVerification: false, email: cleanEmail };
    } catch (e: any) {
      setLoading(false);
      return { success: false, error: e?.message || "Failed to create shop account." };
    }
  };

  const signOut = async () => {
    try {
      localStorage.removeItem(STORAGE_KEY_SHOP_USER);
    } catch {}

    if (supabaseShop) {
      try {
        await supabaseShop.auth.signOut();
      } catch (err) {
        console.warn("Shop Supabase signOut error:", err);
      }
    }

    setShopSession(null);
    setShopUser(null);
    toast.success("Signed out of BeeYield Shop Dashboard account.");
  };

  const signInDemoCustomer = (type: "retail" | "wholesale" | "manager" = "retail") => {
    const demo = DEMO_ACCOUNTS[type] || DEMO_ACCOUNTS.retail;
    setShopUser(demo);
    try {
      localStorage.setItem(STORAGE_KEY_SHOP_USER, JSON.stringify(demo));
    } catch {}
    toast.success(`Logged in as Shop ${demo.role === "wholesale" ? "Wholesale Buyer" : "Customer"}: ${demo.full_name}`);
  };

  const updateProfile = async (data: Partial<ShopCustomerProfile>): Promise<boolean> => {
    if (!shopUser) return false;

    const updated: ShopCustomerProfile = {
      ...shopUser,
      ...data,
      shipping_address: {
        ...(shopUser.shipping_address || { street: "", city: "", county: "" }),
        ...(data.shipping_address || {}),
      },
    };

    setShopUser(updated);
    try {
      localStorage.setItem(STORAGE_KEY_SHOP_USER, JSON.stringify(updated));
    } catch {}

    if (supabaseShop && shopSession?.user) {
      try {
        await supabaseShop.auth.updateUser({
          data: {
            full_name: updated.full_name,
            phone: updated.phone,
            avatar_url: updated.avatar_url,
            shipping_address: updated.shipping_address,
          },
        });
      } catch (err) {
        console.warn("Supabase Shop update profile error:", err);
      }
    }

    return true;
  };

  const refreshShopUser = useCallback(async () => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY_SHOP_USER);
      if (stored) {
        setShopUser(JSON.parse(stored));
      }
    } catch {}
  }, []);

  return (
    <ShopAuthContext.Provider
      value={{
        shopUser,
        shopSession,
        loading,
        isShopAuthenticated: Boolean(shopUser),
        isDedicatedBackend: isDedicatedShopBackendConfigured,
        signIn,
        signUp,
        signOut,
        signInDemoCustomer,
        updateProfile,
        refreshShopUser,
      }}
    >
      {children}
    </ShopAuthContext.Provider>
  );
}

export function useShopAuth(): ShopAuthContextType {
  const ctx = useContext(ShopAuthContext);
  if (!ctx || ctx === defaultShopAuthContext) {
    const stored = getStoredShopCustomer();
    return {
      ...(ctx || defaultShopAuthContext),
      shopUser: ctx?.shopUser ?? stored,
      isShopAuthenticated: Boolean(ctx?.shopUser ?? stored),
    };
  }
  return ctx;
}
