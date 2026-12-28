import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UserForm } from "@/features/users/components/user-form";
import { ROLES, type Role } from "@/features/users/constants";
import type { UserListItem } from "@/features/users/service";

function checkedRoles(user?: UserListItem): Role[] {
  const html: string = renderToStaticMarkup(
    createElement(UserForm<null>, {
      user,
      submitLabel: "Guardar",
      validate: (): null => null,
      save: async (): Promise<{ ok: true; data: null }> => ({ ok: true, data: null }),
      onSaved: (): void => undefined,
    }),
  );
  return ROLES.filter((role: Role): boolean =>
    new RegExp(`<button[^>]*aria-checked="true"[^>]*id="role-${role}"`).test(html),
  );
}

describe("UserForm", (): void => {
  it("al crear, marca solo acreedor", (): void => {
    expect(checkedRoles()).toEqual(["acreedor"]);
  });

  it("al editar, respeta los roles de la persona", (): void => {
    const user: UserListItem = {
      id: "0".repeat(24),
      name: "Ana López",
      username: "ana",
      email: null,
      phone: null,
      roles: ["deudor"],
      status: "active",
    };
    expect(checkedRoles(user)).toEqual(["deudor"]);
  });
});
