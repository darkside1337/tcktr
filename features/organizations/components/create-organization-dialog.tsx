"use client";

import { useActionState, useRef, useState } from "react";
import Link from "next/link";
import { InlineNotice } from "@/components/shared/inline-notice";
import { Button } from "@/components/ui/button";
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

const INITIAL_STATE: CreateOrganizationActionState = { status: "idle" };

const NAME_ID = "org-name";
const SLUG_ID = "org-slug";
const NAME_ERROR_ID = "org-name-error";
const SLUG_ERROR_ID = "org-slug-error";
const SLUG_HINT_ID = "org-slug-hint";
const SIGN_IN_HREF = `/login?${new URLSearchParams({
  reason: "session-expired",
  next: "/organisations",
}).toString()}`;

type CreateOrganizationDialogProps = {
  triggerVariant?: "default" | "secondary";
  defaultOpen?: boolean;
};

export function CreateOrganizationDialog({
  triggerVariant = "secondary",
  defaultOpen = false,
}: CreateOrganizationDialogProps) {
  const [state, formAction, pending] = useActionState(
    createOrganizationAction,
    INITIAL_STATE,
  );
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const slugEdited = useRef(false);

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
    <Dialog defaultOpen={defaultOpen}>
      <DialogTrigger
        render={
          <Button variant={triggerVariant} className="pointer-coarse:h-11" />
        }
      >
        Create organisation
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-[520px]"
        aria-describedby="create-org-description"
      >
        <DialogHeader>
          <DialogTitle>Create organisation</DialogTitle>
          <DialogDescription id="create-org-description">
            This is how your team and customers will find you. The address is
            created from the name and can be edited.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="flex flex-col gap-4">
          {sessionExpired ? (
            <InlineNotice tone="warning" title="Your session expired.">
              Your organisation name and web address are still here.{" "}
              <Link
                href={SIGN_IN_HREF}
                className="font-medium text-foreground underline underline-offset-2"
              >
                Sign in again
              </Link>{" "}
              to finish creating it.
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
            <Label htmlFor={NAME_ID}>Organisation name</Label>
            <Input
              id={NAME_ID}
              name="name"
              value={name}
              onChange={handleNameChange}
              placeholder="Northwind"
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
            <Label htmlFor={SLUG_ID}>Web address</Label>
            <Input
              id={SLUG_ID}
              name="slug"
              value={slug}
              onChange={handleSlugChange}
              placeholder="northwind"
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
              Use lowercase letters, numbers and hyphens only.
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
              render={
                <Button
                  type="button"
                  variant="secondary"
                  className="pointer-coarse:h-11"
                />
              }
            >
              Cancel
            </DialogClose>
            <Button
              type="submit"
              disabled={pending || sessionExpired}
              className="pointer-coarse:h-11"
            >
              {pending ? "Creating organisation…" : "Create organisation"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
