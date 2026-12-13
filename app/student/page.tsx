"use client";

import { StudentDashboard } from "@/src/LegacyApp";
import { clearSession } from "@/src/auth";
import AiChatWidget from "@/src/components/AiChatWidget";
import ProtectedRoute from "@/src/ProtectedRoute";
import { useRouter } from "next/navigation";

export default function StudentRoute() {
  const router = useRouter();

  const handleLogout = () => {
    clearSession();
    router.push("/");
  };

  return (
    <ProtectedRoute role="student">
      <StudentDashboard onLogout={handleLogout} />
      <AiChatWidget portal="student" />
    </ProtectedRoute>
  );
}
