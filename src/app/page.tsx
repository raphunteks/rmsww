import { redirect } from "next/navigation";
import { getAccess, homeFor } from "@/lib/auth/session";

export default async function Home() {
  const access = await getAccess();
  if (!access) redirect("/login");
  if (!access.isActive) redirect("/auth/inactive");
  redirect(homeFor(access.role));
}
