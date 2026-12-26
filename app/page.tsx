import { redirect } from "next/navigation";
import {
  Lobby,
  LobbyUnavailable,
  parseLobbyState,
} from "@/features/demo/components/lobby";
import { getVerifiedClaims } from "@/lib/auth/server";
import { isDemoEnabled } from "@/lib/demo/config";
import { getDemoSignInHref } from "@/lib/demo/sign-in-link";

export const dynamic = "force-dynamic";

type HomePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function HomePage({ searchParams }: HomePageProps) {
  if (!isDemoEnabled()) {
    const claims = await getVerifiedClaims();
    redirect(claims ? "/organisations" : "/login");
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
