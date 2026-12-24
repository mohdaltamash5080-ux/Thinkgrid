/**
 * Dark unless the player chose light. The script runs before the first paint, so
 * there is no flash. It is a fixed string, because the Content Security Policy
 * allows it by its hash.
 */
export const THEME_KEY = "theme";
export const THEME_SCRIPT = `(()=>{let t;try{t=localStorage.getItem("${THEME_KEY}")}catch{}t=t==="light"?"light":"dark";const d=document.documentElement;d.classList.add(t);d.style.colorScheme=t})()`;

export function applyTheme(theme: "light" | "dark") {
  const root = document.documentElement;
  // Everything changes at once, rather than each element fading at its own pace.
  root.classList.add("theme-switching");
  root.classList.remove("light", "dark");
  root.classList.add(theme);
  root.style.colorScheme = theme;
  void root.offsetWidth;
  root.classList.remove("theme-switching");
}
