"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { clearSession, getStoredUser, getToken, storeSession, type StaffUser } from "./api";

type Auth = { user: StaffUser | null; ready: boolean; signIn: (token: string, user: StaffUser) => void; signOut: () => void };
const Ctx = createContext<Auth>({ user: null, ready: false, signIn: () => {}, signOut: () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<StaffUser | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // The token lives in localStorage, which is only readable after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUser(getToken() ? getStoredUser() : null);
    setReady(true);
  }, []);
  const signIn = (token: string, u: StaffUser) => {
    storeSession(token, u);
    setUser(u);
  };
  const signOut = () => {
    clearSession();
    // A full reload drops every cached view of the previous user.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/login");
  };
  return <Ctx.Provider value={{ user, ready, signIn, signOut }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
