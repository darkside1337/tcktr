import { notFound } from "next/navigation";
import {
  Lobby,
  LobbyUnavailable,
  parseLobbyState,
} from "@/features/demo/components/lobby";
import { isDemoEnabled } from "@/lib/demo/config";
import { getDemoSignInHref } from "@/lib/demo/sign-in-link";

export const dynamic = "force-dynamic";

type DemoLobbyPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Explicit demo lobby/entry. It never reads or falls back to the real session;
// with the demo disabled it is a safe 404.
export default async function DemoLobbyPage({
  searchParams,
}: DemoLobbyPageProps) {
  if (!isDemoEnabled()) {
    notFound();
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
