import { requireStaff } from "@/lib/auth";
import { redirect } from "next/navigation";

export const metadata = { title: "Xodim paneli" };

export default async function WorkerLayout({ children }: { children: React.ReactNode }) {
  const p = await requireStaff(["worker"]);
  if (p.role !== "worker") redirect("/dashboard");
  return <div className="mx-auto min-h-dvh max-w-md bg-bg">{children}</div>;
}
