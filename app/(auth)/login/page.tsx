import { redirect } from "next/navigation";
import {
  LoginView,
  parseLoginReason,
  resolveNextPath,
} from "../../../features/auth/components/login-view";
import { getVerifiedClaims } from "../../../lib/auth/server";

export const dynamic = "force-dynamic";

type LoginPageProps = {
  searchParams: Promise<{
    reason?: string | string[];
    next?: string | string[];
  }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const claims = await getVerifiedClaims();
  if (claims) {
    redirect("/organisations");
  }

  const params = await searchParams;

  return (
    <LoginView
      reason={parseLoginReason(params.reason)}
      next={resolveNextPath(params.next)}
    />
  );
}
