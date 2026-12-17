"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from "react";
import { AUTH_EVENT_KEY, announceAuthChange, canResumeSession, getSession, saveSession, clearSession } from "@/lib/auth";
import { ApiRequestError } from "@/lib/api/client";
import { getCurrentUser, logout as logoutRequest, updateProfile as saveProfile } from "@/lib/api/auth";
import { discardUserState } from "@/lib/api/state";
import { SessionUser } from "@/types/auth";

interface AuthContextType {
  user: SessionUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  signedOut: boolean;
  sessionError: string | null;
  retrySession: () => void;
  login: (user: SessionUser) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (name: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [isLoading, setLoading] = useState(true);
  const [signedOut, setSignedOut] = useState(false);
  const generation = useRef(0);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retrySession = useCallback(() => {
    setSessionError(null);
    setLoading(true);
    setAttempt((value) => value + 1);
  }, []);

  const forgetSession = useCallback((explicitSignOut = false) => {
    ++generation.current;
    discardUserState();
    clearSession();
    setSignedOut(explicitSignOut);
    setUser(null);
    setSessionError(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    const version = ++generation.current;
    let active = true;
    const expected = getSession();
    const resume = canResumeSession();
    const expired = () => { if (active) forgetSession(); };
    const changedElsewhere = (event: StorageEvent) => {
      if (event.key === AUTH_EVENT_KEY || event.key === null) expired();
    };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) retrySession(); };
    window.addEventListener("studyflow-session-expired", expired);
    window.addEventListener("storage", changedElsewhere);
    window.addEventListener("pageshow", restored);

    // Defer state changes so Strict Mode can dispose its first mount safely.
    void (async () => {
      await Promise.resolve();
      if (!active || version !== generation.current) return;
      if (!resume || !expected) { forgetSession(); return; }
      try {
        const current = await getCurrentUser();
        if (!active || version !== generation.current) return;
        if (current.id !== expected.id) { forgetSession(); return; }
        saveSession(current);
        setUser(current);
      } catch (error) {
        if (active && version === generation.current) {
          if (error instanceof ApiRequestError && error.status === 401) forgetSession();
          else setSessionError("We could not confirm your sign-in. Check your connection and try again.");
        }
      } finally {
        if (active && version === generation.current) setLoading(false);
      }
    })();
    return () => {
      active = false;
      window.removeEventListener("studyflow-session-expired", expired);
      window.removeEventListener("storage", changedElsewhere);
      window.removeEventListener("pageshow", restored);
    };
  }, [forgetSession, retrySession, attempt]);

  const login = useCallback(async (expected: SessionUser) => {
    const version = ++generation.current;
    discardUserState();
    setSignedOut(false);
    setLoading(true);
    setSessionError(null);
    try {
      const current = await getCurrentUser();
      if (version !== generation.current) throw new Error("Your sign-in changed. Please try again.");
      if (current.id !== expected.id) throw new Error("We could not confirm your sign-in. Please try again.");
      saveSession(current);
      setUser(current);
      announceAuthChange();
    } catch (error) {
      if (version === generation.current) forgetSession();
      throw error;
    } finally {
      if (version === generation.current) setLoading(false);
    }
  }, [forgetSession]);

  const logout = useCallback(async () => {
    const version = ++generation.current;
    await logoutRequest();
    if (version !== generation.current) return;
    forgetSession(true);
    announceAuthChange();
  }, [forgetSession]);

  const updateProfile = useCallback(async (name: string) => {
    const version = generation.current;
    const current = await saveProfile({ name });
    if (version !== generation.current || current.id !== user?.id) {
      throw new Error("Your sign-in changed. Please sign in again.");
    }
    saveSession(current);
    setUser(current);
  }, [user?.id]);

  const value = useMemo(() => ({ user, isLoading, isAuthenticated: !!user, signedOut, sessionError, retrySession, login, logout, updateProfile }),
    [user, isLoading, signedOut, sessionError, retrySession, login, logout, updateProfile]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("This page could not be loaded. Please refresh and try again.");
  return context;
}
