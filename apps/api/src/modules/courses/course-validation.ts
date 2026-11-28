export function canonicalizeBcp47LanguageTag(value: string): string | null {
  try {
    return Intl.getCanonicalLocales(value)[0] ?? null;
  } catch {
    return null;
  }
}

export function isManagedAssetReference(value: string): boolean {
  return /^[A-Za-z0-9_-]{1,128}$/.test(value);
}
