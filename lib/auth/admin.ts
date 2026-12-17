import "server-only";

// Server-only: reads NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SECRET_KEY, never queries domain tables.
export async function deleteAuthUser(userId: string): Promise<void> {
  void userId;
  throw new Error("not implemented");
}
