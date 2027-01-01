import type { Metadata } from "next";
import {
  generateOrgNotFoundMetadata,
  OrgNotFoundSurface,
} from "@/components/shared/org-not-found";

export async function generateMetadata(): Promise<Metadata> {
  return generateOrgNotFoundMetadata();
}

export default async function OrgNotFound() {
  return OrgNotFoundSurface();
}
