import { cn } from "cn";
import { useTranslations } from "next-intl";

type AccountLineProps = {
  email: string;
  name?: string;
  action?: React.ReactNode;
  className?: string;
};

// The signed-in identity line shared by the auth shells. The action is a slot:
// sign out, sign in, or switch account depending on the screen.
export function AccountLine({
  email,
  name,
  action,
  className,
}: AccountLineProps) {
  const t = useTranslations("Common.accountLine");
  const label = name?.trim() || email;
  const monogram = label.slice(0, 1).toUpperCase() || "?";

  return (
    <div
      className={cn(
        "flex w-full flex-wrap items-center justify-center gap-2 text-[13px] leading-5 text-muted-foreground",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-foreground"
      >
        {monogram}
      </span>
      <p className="min-w-0">
        {name ? (
          <>
            <bdi dir="auto" className="text-foreground">
              {name}
            </bdi>{" "}
            <bdi dir="ltr" className="text-muted-foreground">
              {email}
            </bdi>
          </>
        ) : (
          <>
            {t("signedInAs")}{" "}
            <bdi dir="ltr" className="text-foreground">
              {email}
            </bdi>
          </>
        )}
      </p>
      {action ? (
        <span className="inline-flex items-center gap-2">{action}</span>
      ) : null}
    </div>
  );
}
