"use client";

import { useEffect, useRef, useState } from "react";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  removeAvatarAction,
  updateProfileAction,
  uploadAvatarAction,
  type AvatarActionState,
  type UpdateProfileActionState,
} from "@/features/account/actions";
import { ProfileSectionView } from "./profile-section";

const INITIAL_PROFILE_STATE: UpdateProfileActionState = { status: "idle" };
const INITIAL_AVATAR_STATE: AvatarActionState = { status: "idle" };

type AvatarRequest = { kind: "upload"; file: File } | { kind: "remove" };

export function ProfileSectionLive({
  initialDisplayName,
  email,
  initialAvatarUrl,
  uploadsOff = false,
}: {
  initialDisplayName: string;
  email: string;
  initialAvatarUrl: string | null;
  uploadsOff?: boolean;
}) {
  const router = useRouter();
  const t = useTranslations("Account");
  const [state, formAction, profilePending] = useActionState(
    updateProfileAction,
    INITIAL_PROFILE_STATE,
  );
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [avatarUrl, setAvatarUrl] = useState(initialAvatarUrl);
  const [avatarState, setAvatarState] =
    useState<AvatarActionState>(INITIAL_AVATAR_STATE);
  const [avatarPending, setAvatarPending] = useState(false);
  const lastAvatarAction = useRef<AvatarRequest | null>(null);
  const summaryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status === "error" && state.code === "validation") {
      summaryRef.current?.focus();
    }
  }, [state]);

  async function runAvatarRequest(request: AvatarRequest) {
    if (avatarPending) {
      return;
    }
    setAvatarPending(true);
    setAvatarState(INITIAL_AVATAR_STATE);
    try {
      let result: AvatarActionState;
      if (request.kind === "upload") {
        const formData = new FormData();
        formData.set("avatar", request.file);
        result = await uploadAvatarAction(INITIAL_AVATAR_STATE, formData);
      } else {
        result = await removeAvatarAction();
      }
      setAvatarState(result);
      if (result.status === "success") {
        setAvatarUrl(result.avatarUrl);
        router.refresh();
      }
    } catch {
      setAvatarState({
        status: "error",
        code: "unknown",
        operation: request.kind,
        notice:
          request.kind === "remove"
            ? t("profile.avatarRemoveUnexpected")
            : t("profile.avatarUnexpected"),
      });
    } finally {
      setAvatarPending(false);
    }
  }

  function handleFileSelected(file: File) {
    const request: AvatarRequest = { kind: "upload", file };
    lastAvatarAction.current = request;
    void runAvatarRequest(request);
  }

  function handleRemoveAvatar() {
    const request: AvatarRequest = { kind: "remove" };
    lastAvatarAction.current = request;
    void runAvatarRequest(request);
  }

  function handleRetryAvatar() {
    if (lastAvatarAction.current) {
      void runAvatarRequest(lastAvatarAction.current);
    }
  }

  return (
    <ProfileSectionView
      displayName={displayName}
      email={email}
      avatarUrl={avatarUrl}
      profileState={state}
      avatarState={avatarState}
      profilePending={profilePending}
      avatarPending={avatarPending}
      uploadsOff={uploadsOff}
      formAction={formAction}
      onDisplayNameChange={setDisplayName}
      onFileSelected={handleFileSelected}
      onRetryAvatar={handleRetryAvatar}
      onRemoveAvatar={handleRemoveAvatar}
      summaryRef={summaryRef}
    />
  );
}
