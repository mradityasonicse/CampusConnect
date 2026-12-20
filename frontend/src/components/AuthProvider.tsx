"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import { api, ApiClientError } from "@/lib/api";
import {
  buildSampleMe,
  getSamplePreviewPersona,
  isSamplePreviewActive,
  type PreviewPersona,
  SAMPLE_PREVIEW_TOKEN,
  setSamplePreviewActive,
  setSamplePreviewPersona,
} from "@/lib/samplePreview";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase";
import type { MeResponse } from "@/lib/types";

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  previewMode: boolean;
  previewPersona: PreviewPersona;
  accessToken: string | null;
  userEmail: string | null;
  me: MeResponse | null;
  authError: string | null;
  enablePreviewMode: (persona?: PreviewPersona) => void;
  disablePreviewMode: () => void;
  changePreviewPersona: (persona: PreviewPersona) => void;
  refreshMe: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [previewMode, setPreviewMode] = useState(false);
  const [previewPersona, setPreviewPersonaState] = useState<PreviewPersona>("dual");
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadMe = useCallback(async (token: string | null) => {
    if (!token) {
      setMe(null);
      setAuthError(null);
      return;
    }
    try {
      const profile = await api.getMe(token);
      setMe(profile);
      setAuthError(null);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setAuthError(err.message);
      } else {
        setAuthError("Unable to load account context from the CampusConnect API.");
      }
      setMe(null);
    }
  }, []);

  const applyPreviewState = useCallback((persona: PreviewPersona) => {
    setPreviewMode(true);
    setPreviewPersonaState(persona);
    if (persona === "student") {
      setAccessToken(null);
      setUserEmail(null);
      setMe(null);
    } else {
      setAccessToken(SAMPLE_PREVIEW_TOKEN);
      setUserEmail("kavita.sample@example.test");
      setMe(buildSampleMe(persona));
    }
    setAuthError(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (isSamplePreviewActive()) {
      applyPreviewState(getSamplePreviewPersona());
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      const token = data.session?.access_token ?? null;
      setAccessToken(token);
      setUserEmail(data.session?.user?.email ?? null);
      await loadMe(token);
      if (active) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      async (_event, session) => {
        if (!active) return;
        const token = session?.access_token ?? null;
        setAccessToken(token);
        setUserEmail(session?.user?.email ?? null);
        await loadMe(token);
        if (active) setLoading(false);
      }
    );

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [loadMe, applyPreviewState]);

  const enablePreviewMode = useCallback(
    (persona: PreviewPersona = "dual") => {
      setSamplePreviewActive(true);
      setSamplePreviewPersona(persona);
      applyPreviewState(persona);
    },
    [applyPreviewState]
  );

  const changePreviewPersona = useCallback(
    (persona: PreviewPersona) => {
      setSamplePreviewPersona(persona);
      applyPreviewState(persona);
    },
    [applyPreviewState]
  );

  const disablePreviewMode = useCallback(() => {
    setSamplePreviewActive(false);
    setPreviewMode(false);
    setAccessToken(null);
    setUserEmail(null);
    setMe(null);
    setAuthError(null);
  }, []);

  const refreshMe = useCallback(async () => {
    await loadMe(accessToken);
  }, [accessToken, loadMe]);

  const signOut = useCallback(async () => {
    if (previewMode) {
      disablePreviewMode();
      return;
    }
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setAccessToken(null);
    setUserEmail(null);
    setMe(null);
    setAuthError(null);
  }, [previewMode, disablePreviewMode]);

  return (
    <AuthContext.Provider
      value={{
        configured: isSupabaseConfigured,
        loading,
        previewMode,
        previewPersona,
        accessToken,
        userEmail,
        me,
        authError,
        enablePreviewMode,
        disablePreviewMode,
        changePreviewPersona,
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
