import { redirect } from "next/navigation";
import { homePathFor } from "@/lib/auth/permissions";
import { requireUser, type CurrentUser } from "@/lib/auth/session";

export default async function HomePage(): Promise<never> {
  const user: CurrentUser = await requireUser();
  redirect(homePathFor(user.roles));
}
