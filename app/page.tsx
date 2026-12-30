import { redirect } from "next/navigation";
import {
  Lobby,
  LobbyUnavailable,
  parseLobbyState,
} from "@/features/demo/components/lobby";
import { getRealVerifiedClaims } from "@/lib/auth/server";
import { isDemoEnabled } from "@/lib/demo/config";
import { getDemoSignInHref } from "@/lib/demo/sign-in-link";

export const dynamic = "force-dynamic";

type HomePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function HomePage({ searchParams }: HomePageProps) {
  // Real authenticated users always go to the organisation picker, even when
  // the Showcase demo is enabled. Demo cookies never authenticate this route.
  const claims = await getRealVerifiedClaims();
  if (claims) {
    redirect("/organisations");
  }

  if (!isDemoEnabled()) {
    redirect("/login");
  }

  const signInHref = getDemoSignInHref();
  const query = await searchParams;
  const unavailable = parseLobbyState(query.demo);
  return unavailable ? (
    <LobbyUnavailable state={unavailable} signInHref={signInHref} />
  ) : (
    <Lobby signInHref={signInHref} />
  );
}
