"use client";

import { useLayoutEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import usePreferences from "@/hooks/usePreferences";
import { getStorageItem, setStorageItem } from "@/lib/storage";

export default function ThemeInitializer() {
  const { user } = useAuth();
  const { settings, ready } = usePreferences();

  useLayoutEffect(() => {
    const root = document.documentElement;
    const currentTheme = root.classList.contains("dark") ? "dark" : "light";
    // Before preferences load and after sign-out, read the latest device theme.
    const useAccountTheme = Boolean(user && ready);
    const theme = useAccountTheme ? settings.theme : getStorageItem("theme", currentTheme);
    root.classList.toggle("dark", theme === "dark");
    root.classList.toggle("light", theme !== "dark");
    if (useAccountTheme) setStorageItem("theme", settings.theme);
  }, [user, ready, settings.theme]);

  return null;
}
