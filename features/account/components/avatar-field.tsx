import Image from "next/image";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export function avatarInitials(displayName: string): string {
  const source = displayName.trim();
  if (!source) {
    return "?";
  }
  const words = source.split(/\s+/).filter(Boolean);
  const letters =
    words.length > 1 ? `${words[0][0]}${words[1][0]}` : source.slice(0, 2);
  return letters.toUpperCase() || "?";
}

type AvatarFieldProps = {
  inputId?: string;
  displayName: string;
  avatarUrl: string | null;
  uploadsOff?: boolean;
  pending?: boolean;
  onFileSelected?: (file: File) => void;
  onRemove?: () => void;
};

// The profile photo control: the current photo or initials, the labelled file
// input and Remove only when a photo exists. It owns no transport.
export function AvatarField({
  inputId = "account-avatar-photo",
  displayName,
  avatarUrl,
  uploadsOff = false,
  pending = false,
  onFileSelected,
  onRemove,
}: AvatarFieldProps) {
  const t = useTranslations("Account");

  return (
    <div data-avatar-field className="flex flex-wrap items-center gap-4">
      {avatarUrl ? (
        <Image
          src={avatarUrl}
          alt={t("profile.currentPhoto")}
          width={64}
          height={64}
          unoptimized
          className="size-16 shrink-0 rounded-full border border-border object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          data-avatar-initials
          className="inline-flex size-16 shrink-0 items-center justify-center rounded-full bg-surface-container text-base leading-[1.65] font-medium text-foreground"
        >
          {avatarInitials(displayName)}
        </span>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {uploadsOff ? null : (
          <>
            <label
              htmlFor={inputId}
              className={
                pending
                  ? "inline-flex h-9 cursor-not-allowed items-center justify-center rounded-full border border-transparent bg-secondary px-4 text-[13px] leading-5 font-medium text-disabled pointer-coarse:h-11"
                  : "inline-flex h-9 cursor-pointer items-center justify-center rounded-full border border-transparent bg-secondary px-4 text-[13px] leading-5 font-medium text-secondary-foreground transition-colors hover:bg-muted focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring pointer-coarse:h-11"
              }
            >
              {t("profile.uploadPhoto")}
            </label>
            <input
              id={inputId}
              type="file"
              name="avatar"
              accept="image/png,image/jpeg,image/webp"
              disabled={pending}
              aria-label={t("profile.uploadPhoto")}
              className="sr-only"
              onChange={(event) => {
                const input = event.currentTarget;
                const file = input.files?.[0];
                input.value = "";
                if (file) {
                  onFileSelected?.(file);
                }
              }}
            />
          </>
        )}
        {avatarUrl ? (
          <Button
            type="button"
            variant="outline"
            size="default"
            disabled={pending}
            onClick={onRemove}
          >
            {t("profile.removePhoto")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
