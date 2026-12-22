import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "cn";

type SearchFieldProps = {
  id: string;
  label?: string;
  defaultValue?: string;
  name?: string;
  className?: string;
};

// Search is a live, URL-backed control: the typed term is the form's `q` and
// the page reads it back from the address.
export function SearchField({
  id,
  label,
  defaultValue = "",
  name = "q",
  className,
}: SearchFieldProps) {
  const t = useTranslations("Common.search");

  return (
    <div className={cn("relative flex min-w-0 flex-1 items-center", className)}>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute start-3 size-4 text-muted-foreground"
      />
      <input
        id={id}
        type="search"
        name={name}
        aria-label={label ?? t("ticketsLabel")}
        placeholder={t("placeholder")}
        defaultValue={defaultValue}
        className="h-9 w-full min-w-0 rounded-md border border-input bg-card py-1 pe-3 ps-9 text-sm text-foreground transition-colors outline-none placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring [@media(pointer:coarse)]:h-11"
      />
    </div>
  );
}
