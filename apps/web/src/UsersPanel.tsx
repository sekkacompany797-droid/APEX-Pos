import { useEffect, useState, type FormEvent } from "react";
import { inventoryApi } from "./inventory-api";
import { Button, Input, Select, Table } from "./components";
import type { AuthUser, Role } from "@apex-pos/shared";

const roleOptions: Array<{ value: Role; label: string }> = [
  { value: "owner", label: "Owner" },
  { value: "admin", label: "Admin" },
  { value: "manager", label: "Manager" },
  { value: "cashier", label: "Cashier" },
  { value: "inventory_manager", label: "Inventory Manager" },
];

export function UsersPanel() {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState<"active" | "inactive" | "">("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const result = await inventoryApi.listUsers({
        search,
        ...(role ? { role } : {}),
        ...(status ? { status } : {}),
        limit: 100,
      });
      setUsers(result.items);
    } catch {
      setError("Could not load users.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [search, role, status]);

  async function toggleStatus(user: AuthUser) {
    setError("");
    try {
      await inventoryApi.setUserStatus(user.id, !user.active);
      setNotice(user.active ? "User deactivated." : "User activated.");
      await load();
    } catch {
      setError("The account status could not be changed.");
    }
  }

  return (
    <section className="users-panel">
      <div className="inventory-toolbar">
        <Input label="Search users" value={search} onChange={(event) => setSearch(event.target.value)} />
        <Select label="Role" value={role} onChange={(event) => setRole(event.target.value)} options={[{ value: "", label: "All roles" }, ...roleOptions]} />
        <Select label="Status" value={status} onChange={(event) => setStatus(event.target.value as "active" | "inactive" | "")} options={[{ value: "", label: "All statuses" }, { value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]} />
        <Button type="button" onClick={() => setCreating(true)}>Add employee</Button>
      </div>

      {notice && <p role="status">{notice}</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      {loading ? <p>Loading users…</p> : (
        <Table
          caption="Users"
          columns={[
            { key: "name", header: "Full name", cell: (user) => user.displayName },
            { key: "email", header: "Email", cell: (user) => user.email },
            { key: "role", header: "Role", cell: (user) => user.role },
            { key: "status", header: "Status", cell: (user) => user.active ? "Active" : "Inactive" },
            { key: "actions", header: "Actions", cell: (user) => (
              <Button size="sm" variant={user.active ? "danger" : "secondary"} onClick={() => void toggleStatus(user)}>
                {user.active ? "Deactivate" : "Activate"}
              </Button>
            ) },
          ]}
          rows={users}
          getRowKey={(user) => user.id}
        />
      )}

      {creating && <CreateUserDialog onClose={() => setCreating(false)} onCreated={async () => { setCreating(false); await load(); }} />}
    </section>
  );
}

function CreateUserDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => Promise<void> }) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      await inventoryApi.createUser({
        email: String(form.get("email")),
        displayName: String(form.get("displayName")),
        phone: String(form.get("phone") || "") || undefined,
        role: String(form.get("role")) as "admin" | "manager" | "cashier" | "inventory_manager",
        password: String(form.get("password")),
        permissions: [],
        active: true,
      });
      await onCreated();
    } catch {
      setError("Employee could not be created.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="ui-dialog" role="dialog" aria-modal="true" aria-label="Create employee">
      <form onSubmit={submit} className="inventory-toolbar">
        <Input required label="Full name" name="displayName" />
        <Input required type="email" label="Email" name="email" />
        <Input label="Phone" name="phone" />
        <Select required label="Role" name="role" options={roleOptions.filter((option) => option.value !== "owner")} />
        <Input required type="password" label="Password" name="password" />
        {error && <p className="auth-error" role="alert">{error}</p>}
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={saving}>Create employee</Button>
      </form>
    </section>
  );
}
