"use client";

import { useEffect, useMemo, useState } from "react";

import { useAuth } from "@/components/AuthProvider";

export function useAdminCampus() {
  const { accessToken, me } = useAuth();
  const adminRoles = useMemo(
    () => me?.roles.filter((r) => r.role_key === "campus_admin") ?? [],
    [me]
  );
  const [selectedCampusId, setSelectedCampusId] = useState("");

  useEffect(() => {
    if (adminRoles.length > 0 && !selectedCampusId) {
      setSelectedCampusId(adminRoles[0].campus_id);
    }
  }, [adminRoles, selectedCampusId]);

  return { accessToken, adminRoles, selectedCampusId, setSelectedCampusId };
}
