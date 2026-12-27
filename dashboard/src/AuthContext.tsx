import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, getStoredToken, setUnauthorizedHandler, storeToken } from "./api";
import type { PublicUser, SessionResponse } from "./types";

interface AuthContextValue {
  user: PublicUser | null;
  requiredConsentVersion: string | null;
  loading: boolean;
  signIn: (session: SessionResponse) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<PublicUser | null>;
  setUser: (user: PublicUser) => void;
  clearSession: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<PublicUser | null>(null);
  const [requiredConsentVersion, setRequiredConsentVersion] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const clearSession = useCallback(() => {
    storeToken(null);
    setUserState(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(clearSession);
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  useEffect(() => {
    let cancelled = false;
    const bootstrap = async () => {
      if (!getStoredToken()) {
        setLoading(false);
        return;
      }
      try {
        const me = await api.getMe(true);
        if (cancelled) return;
        setUserState(me.user);
        setRequiredConsentVersion(me.requiredConsentVersion);
      } catch {
        if (!cancelled) clearSession();
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  const refresh = useCallback(async (): Promise<PublicUser | null> => {
    try {
      const me = await api.getMe(true);
      setUserState(me.user);
      setRequiredConsentVersion(me.requiredConsentVersion);
      return me.user;
    } catch {
      return null;
    }
  }, []);

  const signIn = useCallback(async (session: SessionResponse) => {
    storeToken(session.token);
    setUserState(session.user);
    try {
      const me = await api.getMe(true);
      setUserState(me.user);
      setRequiredConsentVersion(me.requiredConsentVersion);
    } catch {
      // The session is already stored; the next request will resolve /me.
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Local logout must succeed even if the session already expired.
    }
    clearSession();
  }, [clearSession]);

  const setUser = useCallback((next: PublicUser) => {
    setUserState(next);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      requiredConsentVersion,
      loading,
      signIn,
      signOut,
      refresh,
      setUser,
      clearSession,
    }),
    [user, requiredConsentVersion, loading, signIn, signOut, refresh, setUser, clearSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
