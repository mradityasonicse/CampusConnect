"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { useAuth } from "@/components/AuthProvider";
import { LoadingCredit } from "@/components/CampusConnectLoader";

export default function AuthHubRedirectPage() {
  const router = useRouter();
  const { loading, accessToken, me } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!accessToken) {
      router.replace("/auth/login");
      return;
    }
    const isPrivileged = Boolean(
      me?.is_owner || me?.roles.some((r) => r.role_key === "campus_admin")
    );
    if (me && isPrivileged && !me.mfa_verified) {
      router.replace("/auth/mfa?required=1");
      return;
    }
    if (me && me.teacher_profile_id && !me.mfa_verified && !me.email_otp_verified) {
      router.replace("/auth/mfa?required=1");
      return;
    }
    if (me?.is_owner) {
      router.replace("/owner");
    } else if (me?.roles.some((r) => r.role_key === "campus_admin")) {
      router.replace("/admin/dashboard");
    } else if (me?.teacher_profile_id) {
      router.replace("/teacher/dashboard");
    } else {
      router.replace("/student");
    }
  }, [loading, accessToken, me, router]);

  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      <div className="editorial-card h-40 animate-pulse rounded-2xl p-8" />
      <LoadingCredit />
    </div>
  );
}
