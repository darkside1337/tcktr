import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../../../components/ui/empty";

type ListEmptyProps = {
  icon: React.ReactNode;
  title: React.ReactNode;
  description: React.ReactNode;
  children?: React.ReactNode;
};

// The shared zero-result frame. Callers own the copy, icon and action slot;
// this component only fixes the markup and spacing both lists share.
export function ListEmpty({
  icon,
  title,
  description,
  children,
}: ListEmptyProps) {
  return (
    <Empty className="border-0 bg-transparent px-4 py-16">
      <EmptyHeader className="max-w-md">
        <EmptyMedia variant="icon" className="size-10 rounded-full">
          {icon}
        </EmptyMedia>
        <EmptyTitle className="text-[22px] leading-[30px]">{title}</EmptyTitle>
        <EmptyDescription className="text-[13px] leading-5">
          {description}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="max-w-md">{children}</EmptyContent>
    </Empty>
  );
}
