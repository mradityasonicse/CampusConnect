"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { useAuth } from "@/components/AuthProvider";

export default function AuthHubRedirectPage() {
  const router = useRouter();
  const { loading, accessToken, me } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!accessToken) {
      router.replace("/auth/login");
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
    </div>
  );
}
