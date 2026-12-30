import type { Metadata } from "next";
import { AccountView } from "@/components/account/account-view";

export const metadata: Metadata = { title: "Account", description: "Optional sign-in to keep transcripts on all your devices." };

export default function AccountPage() {
  return <AccountView />;
}
