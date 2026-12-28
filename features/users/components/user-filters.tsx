import Form from "next/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  ROLE_LABELS,
  ROLES,
  STATUS_LABELS,
  USER_STATUSES,
  type Role,
  type UserStatus,
} from "@/features/users/constants";
import type { ListUsersFilters } from "@/features/users/schemas";

export function UserFilters({ filters }: { filters: ListUsersFilters }): React.ReactElement {
  return (
    <Form
      action="/admin/usuarios"
      role="search"
      className="grid grid-cols-2 gap-2 md:grid-cols-[1fr_auto_auto_auto]"
    >
      <Input
        type="search"
        name="q"
        defaultValue={filters.q}
        placeholder="Nombre, usuario, correo o teléfono"
        aria-label="Buscar usuarios"
        className="col-span-2 md:col-span-1"
      />
      <div className="*:w-full">
        <NativeSelect name="rol" defaultValue={filters.rol ?? ""} aria-label="Rol">
          <NativeSelectOption value="">Todos los roles</NativeSelectOption>
          {ROLES.map((role: Role): React.ReactElement => (
            <NativeSelectOption key={role} value={role}>
              {ROLE_LABELS[role]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="*:w-full">
        <NativeSelect name="estado" defaultValue={filters.estado ?? ""} aria-label="Estado">
          <NativeSelectOption value="">Todos los estados</NativeSelectOption>
          {USER_STATUSES.map((status: UserStatus): React.ReactElement => (
            <NativeSelectOption key={status} value={status}>
              {STATUS_LABELS[status]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <Button type="submit" variant="outline" className="col-span-2 md:col-span-1">
        Buscar
      </Button>
    </Form>
  );
}
