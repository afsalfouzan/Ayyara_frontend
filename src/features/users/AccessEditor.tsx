import { clsx } from 'clsx';
import { useState } from 'react';
import { Select } from '@/components/ui/controls';
import { COMBINED_ONLY } from '@/lib/permissions';
import { usePermissionCatalog, type BranchAccess, type Override, type Role, type UserAccess } from './api';
import { OverrideEditor } from './PermissionEditor';

export type AccessBranch = { id: number; name: string; isActive: boolean };

const KINDS = [
  { kind: 'all', label: 'All branches', hint: 'One role in every branch, including ones added later.' },
  { kind: 'branches', label: 'Chosen branches', hint: 'A role for each branch ticked. No All branches view.' },
] as const;

/** Where a person works, and what they may do there. */
export function AccessEditor({ value, onChange, roles, branches }: { value: UserAccess; onChange: (value: UserAccess) => void; roles: Role[]; branches: AccessBranch[] }) {
  // What was set under the other choice, or in a branch since unticked, so that changing back loses nothing.
  const [other, setOther] = useState<UserAccess | null>(null);
  const [unticked, setUnticked] = useState<BranchAccess[]>([]);

  function choose(kind: UserAccess['kind']) {
    if (kind === value.kind) return;
    setOther(value);
    onChange(other?.kind === kind ? other : kind === 'all' ? { kind: 'all', roleId: null, overrides: [] } : { kind: 'branches', branches: [] });
  }

  const chosen = value.kind === 'branches' ? value.branches : [];
  const setChosen = (next: BranchAccess[]) => onChange({ kind: 'branches', branches: [...next].sort((a, b) => a.branchId - b.branchId) });

  function tick(branchId: number, on: boolean) {
    const current = chosen.find((item) => item.branchId === branchId);
    if (on) setChosen([...chosen, unticked.find((item) => item.branchId === branchId) ?? { branchId, roleId: null, overrides: [] }]);
    else if (current) {
      setUnticked([...unticked.filter((item) => item.branchId !== branchId), current]);
      setChosen(chosen.filter((item) => item !== current));
    }
  }

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Where they work" className="grid gap-2 sm:grid-cols-2">
        {KINDS.map((option) => (
          <button
            key={option.kind}
            type="button"
            role="radio"
            aria-checked={value.kind === option.kind}
            onClick={() => choose(option.kind)}
            className={clsx('rounded-xl border p-3 text-left transition-colors', value.kind === option.kind ? 'border-neutral-900 ring-1 ring-neutral-900' : 'border-gray-200 hover:bg-gray-50')}
          >
            <span className="block text-xs font-bold text-neutral-900">{option.label}</span>
            <span className="mt-0.5 block text-[11px] text-gray-500">{option.hint}</span>
          </button>
        ))}
      </div>

      {value.kind === 'all' ? (
        <RoleAndPermissions name="all" roles={roles} roleId={value.roleId} overrides={value.overrides} onChange={(change) => onChange({ ...value, ...change })} />
      ) : (
        <>
          <ul className="space-y-3">
            {/* A closed branch is listed only while they still have it. */}
            {branches
              .filter((branch) => branch.isActive || chosen.some((item) => item.branchId === branch.id))
              .map((branch) => {
                const access = chosen.find((item) => item.branchId === branch.id);
                return (
                  <li key={branch.id} className="rounded-xl border border-gray-200 p-3">
                    <label className="flex cursor-pointer items-center gap-2.5 text-sm font-bold text-neutral-900">
                      <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={Boolean(access)} onChange={(event) => tick(branch.id, event.target.checked)} />
                      {branch.name}
                      {!branch.isActive && <span className="text-[11px] font-medium text-gray-500">(closed)</span>}
                    </label>
                    {access && (
                      <div className="mt-3">
                        <RoleAndPermissions
                          name={`branch-${branch.id}`}
                          branchName={branch.name}
                          roles={roles}
                          roleId={access.roleId}
                          overrides={access.overrides}
                          onChange={(change) => setChosen(chosen.map((item) => (item === access ? { ...item, ...change } : item)))}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
          </ul>
          <p className="text-[11px] text-gray-500">Users, settings and notifications need All branches.</p>
        </>
      )}
    </div>
  );
}

function RoleAndPermissions({
  name,
  branchName,
  roles,
  roleId,
  overrides,
  onChange,
}: {
  name: string;
  /** Set for one of the chosen branches. */
  branchName?: string;
  roles: Role[];
  roleId: number | null;
  overrides: Override[];
  onChange: (change: { roleId?: number | null; overrides?: Override[] }) => void;
}) {
  const catalog = usePermissionCatalog();
  // Within one branch, the pages that belong to no branch can't be given.
  const groups = catalog.data
    ?.map((group) => ({ ...group, permissions: group.permissions.filter((item) => !branchName || !COMBINED_ONLY.has(item.key)) }))
    .filter((group) => group.permissions.length > 0);
  const editor = groups ? (
    <OverrideEditor groups={groups} rolePermissions={roles.find((role) => role.id === roleId)?.permissions ?? []} value={overrides} onChange={(next) => onChange({ overrides: next })} />
  ) : (
    <div className="h-40 animate-pulse rounded-lg bg-surface-muted" />
  );
  const help = '“Role” follows the selected role. Use Grant or Deny for exceptions for this person only.';

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={`role-${name}`} className="mb-1.5 block text-xs font-semibold text-neutral-700">
          {branchName ? `Role in ${branchName}` : 'Role'}
        </label>
        <Select id={`role-${name}`} className="w-full" value={roleId ?? ''} onChange={(event) => onChange({ roleId: event.target.value ? Number(event.target.value) : null })}>
          <option value="">No role</option>
          {roles.map((role) => (
            <option key={role.id} value={role.id}>
              {role.name}
            </option>
          ))}
        </Select>
      </div>
      {branchName ? (
        <details className="group">
          <summary className="cursor-pointer text-xs font-bold text-neutral-900">
            Individual permissions in {branchName}
            {overrides.length > 0 && ` · ${overrides.length} ${overrides.length === 1 ? 'exception' : 'exceptions'}`}
          </summary>
          <p className="mt-2 mb-3 text-xs text-fg-muted">{help}</p>
          {editor}
        </details>
      ) : (
        <div>
          <h3 className="text-sm font-medium text-fg">Individual permissions</h3>
          <p className="mt-0.5 mb-4 text-xs text-fg-muted">{help}</p>
          {editor}
        </div>
      )}
    </div>
  );
}
