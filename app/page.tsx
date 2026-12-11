import { redirect } from "next/navigation";
import { getVerifiedClaims } from "../lib/auth/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const claims = await getVerifiedClaims();
  redirect(claims ? "/organisations" : "/login");
}
