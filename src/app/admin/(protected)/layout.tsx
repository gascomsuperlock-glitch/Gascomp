import { redirect } from "next/navigation";
import { getAdminSession } from "@/features/auth/server/session";

export default async function ProtectedAdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getAdminSession("admin");
  if (!session) redirect("/admin/login");

  return children;
}
