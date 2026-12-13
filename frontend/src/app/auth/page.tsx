"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { useAuth } from "@/components/AuthProvider";

export default function AuthHubRedirectPage() {
  const router = useRouter();
  const { loading, accessToken } = useAuth();

  useEffect(() => {
    if (loading) return;
    router.replace(accessToken ? "/auth/register" : "/auth/login");
  }, [loading, accessToken, router]);

  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      <div className="editorial-card h-40 animate-pulse rounded-2xl p-8" />
    </div>
  );
}
