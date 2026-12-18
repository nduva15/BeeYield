import { createContext, useContext, useEffect, useState, useCallback, useMemo, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabaseBeeYield, supabaseShop } from "@/lib/supabase";
import MainAuthContext from "@/contexts/AuthContext";
import { isEmailVerifiedUser } from "@/lib/emailVerification";
import { broadcastAvatarUpdate, getCachedAvatar, subscribeToAvatarSync } from "@/services/avatarSyncService";

export type Profile = {
  id: string;
  email: string | null;
  full_name: string | null;
  phone: string | null;
  country: string | null;
  avatar_url?: string | null;
};

type AuthCtx = {
  session: Session | null;
  user: User | null;
  beeyieldUser: User | null;
  profile: Profile | null;
  loading: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  signInDemoOwner: (email?: string, name?: string) => void;
  updateAvatar: (url: string) => Promise<boolean>;
};

const Ctx = createContext<AuthCtx | null>(null);

function profileFromUser(u: User | null): Profile | null {
  if (!u) return null;
  const meta = (u.user_metadata || {}) as Record<string, any>;
  const fullName =
    (typeof meta.full_name === "string" && meta.full_name.trim()) ||
    (typeof meta.name === "string" && meta.name.trim()) ||
    (meta.first_name ? `${meta.first_name} ${meta.last_name || ""}`.trim() : null) ||
    (u.email ? u.email.split("@")[0] : null);
  const avatar =
    (typeof meta.avatar_url === "string" && meta.avatar_url) ||
    (typeof meta.picture === "string" && meta.picture) ||
    getCachedAvatar(u.id) ||
    null;

  return {
    id: u.id,
    email: u.email || null,
    full_name: fullName,
    phone: typeof meta.phone === "string" ? meta.phone : null,
    country: typeof meta.country === "string" ? meta.country : null,
    avatar_url: avatar,
  };
}

/**
 * Legacy Provider kept for compatibility with routes that mount it directly.
 * All sessions are strictly live from Supabase (zero hardcoded fallback users).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const client = supabaseBeeYield || supabaseShop;
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (u: User | null) => {
    if (!u || !client) {
      setProfile(null);
      return;
    }
    const base = profileFromUser(u);
    setProfile(base);
    try {
      const { data } = await (client as any)
        .from("profiles")
        .select("id,email,full_name,phone,country,avatar_url")
        .eq("id", u.id)
        .maybeSingle();
      if (data) {
        setProfile({
          id: u.id,
          email: u.email || data.email || null,
          full_name: data.full_name || base?.full_name || null,
          phone: data.phone || base?.phone || null,
          country: data.country || base?.country || null,
          avatar_url: data.avatar_url || base?.avatar_url || null,
        });
      }
    } catch {
      // keep base profile derived from live auth user
    }
  }, [client]);

  useEffect(() => {
    if (!client) {
      setLoading(false);
      return;
    }
    const { data: sub } = client.auth.onAuthStateChange((_e, s) => {
      if (s?.user && !isEmailVerifiedUser(s.user)) {
        setSession(null);
        setUser(null);
        setProfile(null);
        setLoading(false);
        return;
      }
      setSession(s);
      setUser(s?.user ?? null);
      void loadProfile(s?.user ?? null);
      setLoading(false);
    });
    client.auth.getSession().then(({ data }) => {
      const s = data.session ?? null;
      if (s?.user && !isEmailVerifiedUser(s.user)) {
        void client.auth.signOut({ scope: "local" }).catch(() => {});
        setSession(null);
        setUser(null);
        setProfile(null);
        setLoading(false);
        return;
      }
      setSession(s);
      setUser(s?.user ?? null);
      void loadProfile(s?.user ?? null);
      setLoading(false);
    });
    return () => sub.subscription.unsubscribe();
  }, [client, loadProfile]);

  useEffect(() => {
    if (!user?.id) return;
    return subscribeToAvatarSync(user.id, (newUrl) => {
      setUser((prev) =>
        prev
          ? ({ ...prev, user_metadata: { ...(prev.user_metadata || {}), avatar_url: newUrl } } as User)
          : prev,
      );
      setProfile((prev) => (prev ? { ...prev, avatar_url: newUrl } : prev));
    });
  }, [user?.id]);

  const updateAvatar = async (url: string): Promise<boolean> => {
    if (!user?.id) return false;
    try {
      await broadcastAvatarUpdate(user.id, url);
      setProfile((prev) => (prev ? { ...prev, avatar_url: url } : prev));
      return true;
    } catch {
      return false;
    }
  };

  const signOut = async () => {
    try {
      if (client) await client.auth.signOut();
    } catch {}
    setSession(null);
    setUser(null);
    setProfile(null);
  };

  return (
    <Ctx.Provider
      value={{
        session,
        user,
        beeyieldUser: user,
        profile,
        loading,
        signOut,
        refreshProfile: async () => {
          await loadProfile(user);
        },
        signInDemoOwner: () => {},
        updateAvatar,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

/**
 * Unified hook bridged directly to `src/contexts/AuthContext.tsx` so all 19+
 * dashboard components always receive the REAL signed-in user (email, Google
 * name, Google avatar, user_id) instead of an unmounted null context.
 */
export function useAuth(): AuthCtx {
  const localCtx = useContext(Ctx);

  const mainAuth = useContext(MainAuthContext) ?? null;

  const isBeeYieldBackend = mainAuth?.activeBackend === "beeyield";

  const resolvedBeeyieldUser = mainAuth
    ? mainAuth.beeyieldUser
    : (localCtx?.beeyieldUser || localCtx?.user || null);

  const activeUser = mainAuth
    ? (isBeeYieldBackend ? mainAuth.beeyieldUser : mainAuth.user)
    : (localCtx?.beeyieldUser || localCtx?.user || null);

  const activeSession = mainAuth
    ? (isBeeYieldBackend ? mainAuth.beeyieldSession : mainAuth.session)
    : (localCtx?.session || null);

  const derivedProfile = useMemo(() => profileFromUser(activeUser), [activeUser]);

  if (mainAuth) {
    return {
      session: activeSession,
      user: activeUser,
      beeyieldUser: resolvedBeeyieldUser,
      profile: derivedProfile,
      loading: mainAuth.loading || (isBeeYieldBackend && mainAuth.beeyieldAccessLoading),
      signOut: async () => {
        await mainAuth.signOut(mainAuth.activeBackend);
      },
      refreshProfile: async () => {
        const client = mainAuth.activeBackend === "beeyield"
          ? supabaseBeeYield
          : mainAuth.activeBackend === "shop"
            ? supabaseShop
            : (supabaseBeeYield || supabaseShop);
        if (client) {
          await client.auth.getUser();
        }
      },
      signInDemoOwner: () => {},
      updateAvatar: async (url: string) => {
        if (!activeUser?.id) return false;
        try {
          await broadcastAvatarUpdate(activeUser.id, url);
          return true;
        } catch {
          return false;
        }
      },
    };
  }

  return (
    localCtx ?? {
      session: null,
      user: null,
      beeyieldUser: null,
      profile: null,
      loading: false,
      signOut: async () => {},
      refreshProfile: async () => {},
      signInDemoOwner: () => {},
      updateAvatar: async () => false,
    }
  );
}
