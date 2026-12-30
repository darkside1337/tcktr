import { WorkspaceDashboardPage } from "@/app/_workspace/dashboard-page";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function Page(props: PageProps) {
  return <WorkspaceDashboardPage mode="real" {...props} />;
}
