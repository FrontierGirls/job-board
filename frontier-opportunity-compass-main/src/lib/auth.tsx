import type { Session } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import type { ProfileRow } from "@/lib/database.types";
import { getSupabase, supabaseConfigured } from "@/lib/supabase";

export type Profile = Pick<ProfileRow, "id" | "email" | "full_name" | "role" | "status">;

interface AuthState {
  /** False until the browser has restored the session (always false during SSR). */
  ready: boolean;
  configured: boolean;
  session: Session | null;
  profile: Profile | null;
  isAdmin: boolean;
  signOut: () => Promise<void>;
  /** Reload the signed-in user's profile (after they change their name). */
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  useEffect(() => {
    if (!supabaseConfigured()) {
      setConfigured(false);
      setReady(true);
      return;
    }
    const supabase = getSupabase();
    let cancelled = false;

    async function load(next: Session | null) {
      if (!next) {
        if (!cancelled) {
          setSession(null);
          setProfile(null);
          setReady(true);
        }
        return;
      }
      // Profiles RLS lets each user read only their own row; role is set by admins only.
      const { data } = await supabase
        .from("profiles")
        .select("id, email, full_name, role, status")
        .eq("id", next.user.id)
        .maybeSingle();
      if (!cancelled) {
        setSession(next);
        setProfile(data ?? null);
        setReady(true);
      }
    }

    supabase.auth.getSession().then(({ data }) => load(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === "TOKEN_REFRESHED") {
        setSession(next);
        return;
      }
      // Defer the profile query: supabase-js warns against awaiting calls inside this callback.
      setTimeout(() => load(next), 0);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  const signOut = useCallback(async () => {
    await getSupabase().auth.signOut();
  }, []);

  const refreshProfile = useCallback(async () => {
    const supabase = getSupabase();
    const { data: s } = await supabase.auth.getSession();
    if (!s.session) return;
    const { data } = await supabase
      .from("profiles")
      .select("id, email, full_name, role, status")
      .eq("id", s.session.user.id)
      .maybeSingle();
    setProfile(data ?? null);
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      configured,
      session,
      profile,
      isAdmin: profile?.role === "admin" && profile.status === "active",
      signOut,
      refreshProfile,
    }),
    [ready, configured, session, profile, signOut, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
