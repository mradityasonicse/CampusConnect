"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { api, ApiClientError } from "@/lib/api";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase";
import type { MeResponse } from "@/lib/types";

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  accessToken: string | null;
  userEmail: string | null;
  me: MeResponse | null;
  authError: string | null;
  refreshMe: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const reqSeqRef = useRef(0);
  const lastLoadedTokenRef = useRef<string | null>(null);

  const loadMe = useCallback(async (token: string | null, force = false) => {
    if (!token) {
      reqSeqRef.current += 1;
      lastLoadedTokenRef.current = null;
      setMe(null);
      setAuthError(null);
      return;
    }
    if (!force && lastLoadedTokenRef.current === token) {
      return;
    }
    const seq = ++reqSeqRef.current;
    lastLoadedTokenRef.current = token;
    try {
      const profile = await api.getMe(token);
      if (seq !== reqSeqRef.current) return;
      setMe(profile);
      setAuthError(null);
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      lastLoadedTokenRef.current = null;
      if (err instanceof ApiClientError) {
        setAuthError(err.message);
      } else {
        setAuthError("Unable to load account details right now.");
      }
      setMe(null);
    }
  }, []);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;

    const { data: listener } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (!active) return;
        const token = session?.access_token ?? null;
        setAccessToken(token);
        setUserEmail(session?.user?.email ?? null);
        // Only force reload on explicit sign-in / user update; deduplicate INITIAL_SESSION.
        const force = event === "SIGNED_IN" || event === "USER_UPDATED";
        await loadMe(token, force);
        if (active) setLoading(false);
      }
    );

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      const token = data.session?.access_token ?? null;
      setAccessToken(token);
      setUserEmail(data.session?.user?.email ?? null);
      await loadMe(token, false);
      if (active) setLoading(false);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [loadMe]);

  const refreshMe = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      const freshToken = data.session?.access_token ?? null;
      setAccessToken(freshToken);
      setUserEmail(data.session?.user?.email ?? null);
      await loadMe(freshToken, true);
      return;
    }
    await loadMe(accessToken, true);
  }, [accessToken, loadMe]);

  const signOut = useCallback(async () => {
    reqSeqRef.current += 1;
    lastLoadedTokenRef.current = null;
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setAccessToken(null);
    setUserEmail(null);
    setMe(null);
    setAuthError(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        configured: isSupabaseConfigured,
        loading,
        accessToken,
        userEmail,
        me,
        authError,
        refreshMe,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
