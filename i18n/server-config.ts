import "server-only";

function readBooleanEnv(name: string): boolean {
  const value = process.env[name];
  return value === "1" || value === "true";
}

export function isArabicEnabled(): boolean {
  return readBooleanEnv("I18N_ARABIC_ENABLED");
}

export function isPseudoRtlEnabled(): boolean {
  return process.env.NODE_ENV !== "production";
}

export function isLanguageSwitcherVisible(): boolean {
  return isArabicEnabled();
}
