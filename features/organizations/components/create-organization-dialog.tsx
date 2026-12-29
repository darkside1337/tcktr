"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { InlineNotice } from "@/components/shared/inline-notice";
import { Button } from "@/components/ui/button";
import {
  clearCreateOrganizationDraft,
  readCreateOrganizationDraft,
  writeCreateOrganizationDraft,
} from "@/lib/drafts/session-drafts";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createOrganizationAction,
  type CreateOrganizationActionState,
} from "@/features/organizations/actions";
import { deriveSlug } from "@/features/organizations/schemas";
import { sessionExpiredLoginHref } from "@/lib/auth/session-expired-login";

const INITIAL_STATE: CreateOrganizationActionState = { status: "idle" };

const NAME_ID = "org-name";
const SLUG_ID = "org-slug";
const NAME_ERROR_ID = "org-name-error";
const SLUG_ERROR_ID = "org-slug-error";
const SLUG_HINT_ID = "org-slug-hint";
const SIGN_IN_HREF = sessionExpiredLoginHref(
  "/organisations?create=1",
  "search-params",
);

type CreateOrganizationDialogProps = {
  viewerId: string;
  triggerVariant?: "default" | "secondary";
  defaultOpen?: boolean;
};

export function CreateOrganizationDialog({
  viewerId,
  triggerVariant = "secondary",
  defaultOpen = false,
}: CreateOrganizationDialogProps) {
  const t = useTranslations("Organizations.create");
  const [state, formAction, pending] = useActionState(
    createOrganizationAction,
    INITIAL_STATE,
  );
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const slugEdited = useRef(false);
  const expiredSavedState = useRef<CreateOrganizationActionState | null>(null);

  useEffect(() => {
    const scope = { viewerId };
    const saved = readCreateOrganizationDraft(scope);
    if (!saved) {
      return;
    }
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) {
        return;
      }
      clearCreateOrganizationDraft(scope);
      setName((current) => current || saved.name);
      setSlug((current) => current || saved.slug);
      slugEdited.current = saved.slug !== deriveSlug(saved.name);
    });
    return () => {
      cancelled = true;
    };
  }, [viewerId]);

  useEffect(() => {
    if (state.status !== "error" || state.code !== "unauthenticated") {
      return;
    }
    if (expiredSavedState.current === state) {
      return;
    }
    expiredSavedState.current = state;
    writeCreateOrganizationDraft(
      { viewerId },
      { name: state.values.name, slug: state.values.slug },
    );
  }, [state, viewerId]);

  const fieldErrors = state.status === "error" ? state.fieldErrors : {};
  const sessionExpired =
    state.status === "error" && state.code === "unauthenticated";

  function handleNameChange(event: React.ChangeEvent<HTMLInputElement>) {
    const value = event.target.value;
    setName(value);
    if (!slugEdited.current) {
      setSlug(deriveSlug(value));
    }
  }

  function handleSlugChange(event: React.ChangeEvent<HTMLInputElement>) {
    slugEdited.current = true;
    setSlug(event.target.value);
  }

  return (
    <Dialog
      defaultOpen={defaultOpen}
      onOpenChange={(open) => {
        if (!open) {
          clearCreateOrganizationDraft({ viewerId });
        }
      }}
    >
      <DialogTrigger
        render={
          <Button variant={triggerVariant} className="pointer-coarse:h-11" />
        }
      >
        {t("trigger")}
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-[520px]"
        aria-describedby="create-org-description"
      >
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription id="create-org-description">
            {t("description")}
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="flex flex-col gap-4">
          {sessionExpired ? (
            <InlineNotice tone="warning" title={t("sessionExpiredTitle")}>
              {t.rich("sessionExpiredBody", {
                signIn: (chunks) => (
                  <Link
                    href={SIGN_IN_HREF}
                    className="font-medium text-foreground underline underline-offset-2"
                  >
                    {chunks}
                  </Link>
                ),
              })}
            </InlineNotice>
          ) : null}
          {state.status === "error" &&
          !sessionExpired &&
          Object.keys(fieldErrors).length === 0 ? (
            <p role="alert" className="text-[13px] leading-5 text-destructive">
              {state.notice}
            </p>
          ) : null}

          <div className="flex flex-col gap-2">
            <Label htmlFor={NAME_ID}>{t("nameLabel")}</Label>
            <Input
              id={NAME_ID}
              name="name"
              value={name}
              onChange={handleNameChange}
              placeholder={t("namePlaceholder")}
              autoComplete="organization"
              readOnly={sessionExpired}
              autoFocus
              className="pointer-coarse:h-11"
              aria-invalid={fieldErrors.name ? true : undefined}
              aria-describedby={fieldErrors.name ? NAME_ERROR_ID : undefined}
            />
            {fieldErrors.name ? (
              <p id={NAME_ERROR_ID} className="text-[13px] text-destructive">
                {fieldErrors.name}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor={SLUG_ID}>{t("slugLabel")}</Label>
            <Input
              id={SLUG_ID}
              name="slug"
              value={slug}
              onChange={handleSlugChange}
              placeholder={t("slugPlaceholder")}
              readOnly={sessionExpired}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="pointer-coarse:h-11"
              aria-invalid={fieldErrors.slug ? true : undefined}
              aria-describedby={
                fieldErrors.slug
                  ? `${SLUG_HINT_ID} ${SLUG_ERROR_ID}`
                  : SLUG_HINT_ID
              }
            />
            <p
              id={SLUG_HINT_ID}
              className="text-[13px] leading-5 text-muted-foreground"
            >
              {t("slugHint")}
            </p>
            {fieldErrors.slug ? (
              <p
                id={SLUG_ERROR_ID}
                role="alert"
                className="text-[13px] leading-5 text-destructive"
              >
                {fieldErrors.slug}
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <DialogClose
              onClick={() => clearCreateOrganizationDraft({ viewerId })}
              render={
                <Button
                  type="button"
                  variant="secondary"
                  className="pointer-coarse:h-11"
                />
              }
            >
              {t("cancel")}
            </DialogClose>
            <Button
              type="submit"
              disabled={pending || sessionExpired}
              className="pointer-coarse:h-11"
            >
              {pending ? t("pending") : t("submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
