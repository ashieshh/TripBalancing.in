/**
 * Validates browser-safe Supabase configuration before the client is initialized.
 * HTTP is accepted only for localhost during development; production always requires HTTPS.
 */
export function isValidSupabaseConfiguration(
  urlValue: unknown,
  keyValue: unknown,
  isDevelopment: boolean
): boolean {
  const supabaseUrl = String(urlValue || "").trim();
  const supabaseAnonKey = String(keyValue || "").trim();

  let isValidSupabaseUrl = false;
  try {
    const parsed = new URL(supabaseUrl);
    const isSecureProtocol = parsed.protocol === "https:";
    const isLocalDevelopmentUrl = isDevelopment &&
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
    isValidSupabaseUrl = (isSecureProtocol || isLocalDevelopmentUrl) &&
      parsed.hostname.length > 0 &&
      !/YOUR_SUPABASE_URL|example\.supabase\.co/i.test(supabaseUrl);
  } catch {
    isValidSupabaseUrl = false;
  }

  const isValidSupabaseKey = supabaseAnonKey.length > 0 &&
    !/^YOUR_|^replace[-_ ]?me|^placeholder$/i.test(supabaseAnonKey);

  return isValidSupabaseUrl && isValidSupabaseKey;
}
