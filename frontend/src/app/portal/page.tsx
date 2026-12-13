import { redirect } from "next/navigation";

export default function LegacyPortalRedirectPage() {
  redirect("/teacher/dashboard");
}
