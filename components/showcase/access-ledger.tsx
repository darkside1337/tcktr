import { useTranslations } from "next-intl";

import { AccessLedgerRow } from "@/components/showcase/access-ledger-row";
import { DEMO_PEOPLE } from "@/features/demo/domain";

export type AccessLedgerProps = {
  className?: string;
};

export function AccessLedger({ className }: AccessLedgerProps) {
  const t = useTranslations();

  return (
    <section
      aria-labelledby="tk-ledger-title"
      className={`flex w-full flex-col rounded-xl border border-border bg-surface font-sans text-on-surface${className ? ` ${className}` : ""}`}
    >
      <div className="flex flex-col gap-1 px-6 pt-6 pb-4 max-[720px]:px-4 max-[720px]:pt-4 max-[720px]:pb-2">
        <p className="m-0 text-[13px] leading-5 font-medium text-on-surface-variant">
          {t("Demo.ledger.kicker")}
        </p>
        <h2
          id="tk-ledger-title"
          className="m-0 text-[22px] leading-[30px] font-semibold max-[720px]:text-[19px] max-[720px]:leading-[30px]"
        >
          {t("Demo.ledger.title")}
        </h2>
      </div>

      <ul className="m-0 list-none ps-6 pe-0 max-[720px]:ps-4">
        <AccessLedgerRow
          withheld
          initials={DEMO_PEOPLE.customer.initials}
          name={t("Demo.personas.maya.name")}
          role={t("Demo.personas.maya.role")}
          sees={t("Demo.ledger.rows.maya.sees")}
          note={t("Demo.ledger.rows.maya.note")}
        />
        <AccessLedgerRow
          initials={DEMO_PEOPLE.agent.initials}
          name={t("Demo.personas.jordan.name")}
          role={t("Demo.personas.jordan.role")}
          sees={t("Demo.ledger.rows.jordan.sees")}
          note={t("Demo.ledger.rows.jordan.note")}
        />
        <AccessLedgerRow
          initials={DEMO_PEOPLE.owner.initials}
          name={t("Demo.personas.priya.name")}
          role={t("Demo.personas.priya.role")}
          sees={t("Demo.ledger.rows.priya.sees")}
          note={t("Demo.ledger.rows.priya.note")}
        />
      </ul>

      <p className="m-0 border-t border-border px-6 py-4 text-[13px] leading-5 text-on-surface-variant max-[720px]:p-4">
        {t("Demo.ledger.note")}
      </p>
    </section>
  );
}
