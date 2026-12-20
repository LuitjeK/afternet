import "server-only";

function need(name: string) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}

export const env = {
  get databaseUrl() { return need("DATABASE_URL"); },
  get supabaseUrl() { return need("NEXT_PUBLIC_SUPABASE_URL"); },
  get publishableKey() { return need("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"); },
  get secretKey() { return need("SUPABASE_SECRET_KEY"); },
  get signupCode() { return process.env.SIGNUP_CODE ?? ""; },
};
