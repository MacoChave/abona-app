import { redirect } from "next/navigation";

/** El resumen general llega en la fase 4; mientras tanto el inicio son las cuentas. */
export default function AcreedorPage(): never {
  redirect("/acreedor/cuentas");
}
