import type { ReactNode } from "react";

export function Micro({ children }: { children: ReactNode }) {
  return <span className="ink-micro ink:text-muted">{children}</span>;
}

export function Section({
  id,
  index,
  title,
  description,
  children,
}: {
  id: string;
  index: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="ink:scroll-mt-6 ink:border-t ink:border-line ink:pt-8 ink:pb-16"
    >
      <div className="ink:mb-8 ink:flex ink:flex-col ink:gap-3">
        <div className="ink:flex ink:items-baseline ink:gap-3">
          <span className="ink-micro ink:shrink-0 ink:text-muted">{index}</span>
          <h2
            id={`${id}-title`}
            className="ink:text-[1.5rem] ink:leading-[1.2] ink:font-semibold ink:tracking-[-0.02em]"
          >
            {title}
          </h2>
        </div>
        {description ? (
          <p className="ink:max-w-[62ch] ink:text-body ink:text-muted">
            {description}
          </p>
        ) : null}
      </div>
      <div className="ink:flex ink:flex-col ink:gap-10">{children}</div>
    </section>
  );
}

export function Subsection({
  title,
  note,
  children,
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="ink:flex ink:flex-col ink:gap-3">
      <div className="ink:flex ink:flex-wrap ink:items-baseline ink:justify-between ink:gap-2">
        <h3 className="ink:text-[1rem] ink:leading-6 ink:font-semibold">
          {title}
        </h3>
        {note ? (
          <p className="ink:max-w-[58ch] ink:text-small ink:text-muted">
            {note}
          </p>
        ) : null}
      </div>
      {children}
    </div>
  );
}

export function Specimen({
  title,
  note,
  children,
  bodyClassName = "ink:p-4",
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
  bodyClassName?: string;
}) {
  return (
    <div className="ink:overflow-hidden ink:rounded-panel ink:border ink:border-line ink:bg-paper">
      <div className="ink:flex ink:flex-wrap ink:items-baseline ink:justify-between ink:gap-2 ink:border-b ink:border-line ink:px-4 ink:py-2.5">
        <span className="ink-micro ink:text-ink">{title}</span>
        {note ? (
          <span className="ink:text-small ink:text-muted">{note}</span>
        ) : null}
      </div>
      <div className={bodyClassName}>{children}</div>
    </div>
  );
}

export function Callout({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="ink:rounded-panel ink:border ink:border-ink ink:p-4">
      <p className="ink-micro ink:mb-2 ink:text-ink">{title}</p>
      <div className="ink:text-body ink:text-ink-2">{children}</div>
    </div>
  );
}

export function SpecimenGrid({
  children,
  columns = 2,
}: {
  children: ReactNode;
  columns?: 1 | 2;
}) {
  return (
    <div
      className={
        columns === 2
          ? "ink:grid ink:grid-cols-1 ink:gap-4 ink:lg:grid-cols-2"
          : "ink:grid ink:grid-cols-1 ink:gap-4"
      }
    >
      {children}
    </div>
  );
}

export function DataTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: ReadonlyArray<{ key: string; label: string; className?: string }>;
  rows: ReadonlyArray<Record<string, ReactNode>>;
}) {
  return (
    <>
      <div className="ink:hidden ink:md:block ink:overflow-hidden ink:rounded-panel ink:border ink:border-line">
        <table className="ink:w-full ink:border-collapse ink:text-left">
          <caption className="ink:sr-only">{caption}</caption>
          <thead>
            <tr className="ink:border-b ink:border-line">
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={
                    "ink:px-3 ink:py-2 ink:text-[0.6875rem] ink:font-semibold ink:tracking-[0.08em] ink:text-muted ink:uppercase " +
                    (column.className ?? "")
                  }
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr
                key={index}
                className="ink:border-b ink:border-line ink:align-top ink:last:border-0"
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className="ink:px-3 ink:py-2.5 ink:text-small ink:text-ink-2"
                  >
                    {row[column.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="ink:flex ink:flex-col ink:divide-y ink:divide-line ink:rounded-panel ink:border ink:border-line ink:md:hidden">
        {rows.map((row, index) => (
          <div
            key={index}
            className="ink:flex ink:flex-col ink:gap-1.5 ink:p-3"
          >
            {columns.map((column) => (
              <div
                key={column.key}
                className="ink:grid ink:grid-cols-[5.5rem_minmax(0,1fr)] ink:gap-2"
              >
                <span className="ink-micro ink:text-muted">{column.label}</span>
                <span className="ink:min-w-0 ink:text-small ink:text-ink-2 ink:break-words">
                  {row[column.key]}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
