import { redirect } from "next/navigation";
import { PengeministerietClient } from "@/components/pengeministeriet-client";
import { getCurrentUserFromCookies } from "@/lib/auth";
import { issueFormToken } from "@/lib/form-token";

export default async function PengeministerietPage() {
  const user = await getCurrentUserFromCookies();
  if (user) {
    redirect("/dashboard");
  }

  return <PengeministerietClient formToken={issueFormToken()} turnstileSiteKey={process.env.TURNSTILE_SITE_KEY ?? null} />;
}