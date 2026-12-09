"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { apiGet, apiPost, setCsrfToken } from "@/lib/api";
import type { AuthUser, UserRole } from "@/types/ehr";

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  registerPatient: (
    fullName: string,
    email: string,
    password: string,
  ) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function getDashboardPath(role: UserRole): string {
  switch (role) {
    case "PATIENT":
      return "/patient/dashboard";
    case "DOCTOR":
      return "/doctor/dashboard";
    case "HOSPITAL_ADMIN":
      return "/hospital/dashboard";
    case "SUPER_ADMIN":
      return "/admin/dashboard";
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const data = await apiGet<{ user: AuthUser; csrfToken: string }>(
        "/auth/me",
      );
      setCsrfToken(data.csrfToken);
      setUser(data.user);
      return data.user;
    } catch {
      setCsrfToken(null);
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiGet<{ user: AuthUser; csrfToken: string }>("/auth/me")
      .then((data) => {
        if (!active) return;
        setCsrfToken(data.csrfToken);
        setUser(data.user);
      })
      .catch(() => {
        if (!active) return;
        setCsrfToken(null);
        setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const data = await apiPost<{ user: AuthUser; csrfToken: string }>(
      "/auth/login",
      { email, password },
    );
    setCsrfToken(data.csrfToken);
    setUser(data.user);
    return data.user;
  }, []);

  const registerPatient = useCallback(
    async (fullName: string, email: string, password: string) => {
      const data = await apiPost<{ user: AuthUser; csrfToken: string }>(
        "/auth/register",
        { fullName, email, password },
      );
      setCsrfToken(data.csrfToken);
      setUser(data.user);
      return data.user;
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await apiPost<null>("/auth/logout");
    } finally {
      setCsrfToken(null);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        registerPatient,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}
