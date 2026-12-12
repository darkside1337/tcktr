import { StateSurface } from "./state-surface";

type RoleDeniedProps = {
  title: string;
  explanation: string;
  action: React.ReactNode;
  note: React.ReactNode;
};

// The in-shell P-23 composition. The shell (staff rail or customer header) is
// the layout's job; this renders only the state panel, so it carries no role
// logic and no route knowledge.
export function RoleDenied({
  title,
  explanation,
  action,
  note,
}: RoleDeniedProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col p-4 md:p-8">
      <div className="flex min-h-[336px] flex-1 items-center justify-center rounded-xl border border-border bg-card p-4 md:p-8">
        <StateSurface
          size="inline"
          icon="lock"
          title={title}
          explanation={explanation}
          actions={action}
          note={note}
        />
      </div>
    </div>
  );
}
