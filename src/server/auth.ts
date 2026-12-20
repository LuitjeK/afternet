import "server-only";
import { supabaseServer } from "@/lib/supabase/server";

export async function currentUserId(): Promise<string | null> {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}
