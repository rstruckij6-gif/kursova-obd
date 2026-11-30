import { useState } from "react";

export type Theme = "light" | "dark";
function stored(): Theme | null {
  try {
    const value = localStorage.getItem("kontur-theme");
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}
const preferred = (): Theme => stored() ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
export function applyTheme(theme: Theme = preferred()) {
  document.documentElement.dataset.theme = theme;
}
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(preferred);
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    applyTheme(next);
    try {
      localStorage.setItem("kontur-theme", next);
    } catch {
      return;
    }
  };
  return [theme, toggle];
}
