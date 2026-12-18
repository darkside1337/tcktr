"use server";

export type CountsRevisionActionResult = { revision: string } | null;

export async function checkTicketCountsRevisionAction(
  organizationSlug: string,
): Promise<CountsRevisionActionResult> {
  void organizationSlug;
  throw new Error("not implemented");
}
