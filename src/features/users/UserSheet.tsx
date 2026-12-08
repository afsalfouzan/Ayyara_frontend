import { KeyRound, RefreshCw } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { z } from 'zod';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { controlClass, FormField, Switch } from '@/components/ui/controls';
import { ErrorState } from '@/components/ui/DataState';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/Toast';
import { useSession } from '@/features/auth/session';
import { useBranch, useUnsaved } from '@/features/branches/useBranch';
import { fieldErrorsOf, generateTemporaryPassword, messageOf } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { COMBINED_ONLY } from '@/lib/permissions';
import { AccessEditor, type AccessBranch } from './AccessEditor';
import {
  useCreateUser,
  useResetPassword,
  useRoles,
  useUpdateUser,
  useUser,
  type UserAccess,
  type UserDetail,
} from './api';

const passwordRule = z
  .string()
  .min(10, 'At least 10 characters')
  .max(128)
  .refine((value) => /[a-zA-Z]/.test(value) && /[^a-zA-Z]/.test(value), 'Use letters and at least one number or symbol');

const createSchema = z.object({
  name: z.string().trim().min(2, 'Enter a name').max(120),
  email: z.email('Enter a valid email'),
  temporaryPassword: passwordRule,
});

type Mode = { kind: 'create' } | { kind: 'edit'; id: number };

export function UserSheet({ mode, onClose }: { mode: Mode | null; onClose: () => void }) {
  return (
    <Sheet
      open={mode != null}
      onClose={onClose}
      title={mode?.kind === 'create' ? 'Add user' : 'Edit user'}
      description={mode?.kind === 'create' ? 'They will be asked to set their own password at first sign-in.' : undefined}
    >
      {mode?.kind === 'create' && <CreateUserForm onDone={onClose} />}
      {mode?.kind === 'edit' && <EditUser id={mode.id} onDone={onClose} />}
    </Sheet>
  );
}

/** What is sent: within one branch, the pages that belong to no branch are left out. */
function toSend(access: UserAccess): UserAccess {
  if (access.kind === 'all') return access;
  return { kind: 'branches', branches: access.branches.map((item) => ({ ...item, overrides: item.overrides.filter((override) => !COMBINED_ONLY.has(override.permission)) })) };
}

/** The same access gives the same text, whatever order its exceptions are in. */
function textOf(access: UserAccess) {
  const one = (item: { roleId: number | null; overrides: { permission: string; effect: string }[] }) => [item.roleId, item.overrides.map((o) => `${o.permission}:${o.effect}`).sort()];
  return JSON.stringify(access.kind === 'all' ? ['all', one(access)] : ['branches', [...access.branches].sort((a, b) => a.branchId - b.branchId).map((item) => [item.branchId, one(item)])]);
}

const noBranchChosen = (access: UserAccess) => access.kind === 'branches' && access.branches.length === 0;

function TemporaryPasswordField({ value, onChange, error }: { value: string; onChange: (value: string) => void; error?: string }) {
  return (
    <FormField label="Temporary password" htmlFor="temporaryPassword" error={error} hint="Share it with the person securely. They must change it when they first sign in.">
      <div className="flex gap-2">
        <input id="temporaryPassword" className={`${controlClass} flex-1 font-mono`} value={value} onChange={(event) => onChange(event.target.value)} autoComplete="new-password" spellCheck={false} />
        <Button variant="secondary" onClick={() => onChange(generateTemporaryPassword())}>
          <RefreshCw className="size-3.5" aria-hidden />
          Generate
        </Button>
      </div>
    </FormField>
  );
}

function CreateUserForm({ onDone }: { onDone: () => void }) {
  const roles = useRoles();
  const createUser = useCreateUser();
  const { branch, branches } = useBranch();
  // Starts with the least: one branch (the one open now) and no role.
  const [startingBranch] = useState(() => branch?.id ?? branches.find((item) => item.isMain)?.id ?? branches[0]?.id);
  const [access, setAccess] = useState<UserAccess>(() => ({ kind: 'branches', branches: startingBranch ? [{ branchId: startingBranch, roleId: null, overrides: [] }] : [] }));
  const [password, setPassword] = useState(generateTemporaryPassword);
  const [typed, setTyped] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useUnsaved(typed);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const parsed = createSchema.safeParse({ ...data, temporaryPassword: password });
    if (!parsed.success) {
      const fieldErrors = z.flattenError(parsed.error).fieldErrors;
      setErrors(Object.fromEntries(Object.entries(fieldErrors).map(([key, messages]) => [key, messages?.[0] ?? ''])));
      return;
    }
    if (noBranchChosen(access)) {
      setErrors({ access: 'Choose at least one branch' });
      return;
    }
    setErrors({});
    try {
      await createUser.mutateAsync({ ...parsed.data, access: toSend(access) });
      toast(`${parsed.data.name} has been added`);
      onDone();
    } catch (error) {
      const fieldErrors = fieldErrorsOf(error);
      if (Object.keys(fieldErrors).length) setErrors(fieldErrors);
      else toast(messageOf(error), 'error');
    }
  }

  return (
    <form onSubmit={handleSubmit} onChange={() => setTyped(true)} noValidate className="space-y-5">
      <FormField label="Full name" htmlFor="name" error={errors.name}>
        <input id="name" name="name" className={`${controlClass} w-full`} autoComplete="off" />
      </FormField>
      <FormField label="Email" htmlFor="email" error={errors.email}>
        <input id="email" name="email" type="email" className={`${controlClass} w-full`} autoComplete="off" />
      </FormField>
      <section>
        <h3 className="mb-2 text-xs font-semibold text-neutral-700">Access</h3>
        <AccessEditor
          value={access}
          onChange={(next) => {
            setAccess(next);
            setTyped(true);
          }}
          roles={roles.data ?? []}
          branches={branches}
        />
        {errors.access && <p className="mt-1.5 text-xs text-danger">{errors.access}</p>}
      </section>
      <TemporaryPasswordField value={password} onChange={setPassword} error={errors.temporaryPassword} />
      <div className="flex justify-end gap-2 border-t border-border pt-5">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={createUser.isPending}>
          Add user
        </Button>
      </div>
    </form>
  );
}

function EditUser({ id, onDone }: { id: number; onDone: () => void }) {
  const user = useUser(id);
  if (user.isPending) return <div className="h-64 animate-pulse rounded-lg bg-surface-muted" />;
  if (user.error) return <ErrorState error={user.error} onRetry={() => void user.refetch()} />;
  // Re-mount the form whenever fresh data arrives so local edits start from the saved state.
  return <EditUserForm key={JSON.stringify(user.data)} user={user.data} onDone={onDone} />;
}

function EditUserForm({ user, onDone }: { user: UserDetail; onDone: () => void }) {
  const { user: me } = useSession();
  const roles = useRoles();
  const { branches } = useBranch();
  const updateUser = useUpdateUser(user.id);
  const resetPassword = useResetPassword(user.id);

  const [name, setName] = useState(user.name);
  const [access, setAccess] = useState<UserAccess>(user.access);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [tempPassword, setTempPassword] = useState(generateTemporaryPassword);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const isSelf = me?.id === user.id;
  const locked = user.isOwner || isSelf;
  // A closed branch they still have is not in everyone's list of branches.
  const choices: AccessBranch[] = [...branches, ...user.branches.filter((item) => !branches.some((branch) => branch.id === item.branchId)).map((item) => ({ id: item.branchId, name: item.branchName, isActive: false }))];
  const accessChanged = !locked && textOf(access) !== textOf(user.access);
  useUnsaved(name !== user.name || accessChanged);

  async function save() {
    if (accessChanged && noBranchChosen(access)) {
      setErrors({ access: 'Choose at least one branch' });
      return;
    }
    const change = { ...(name !== user.name ? { name } : {}), ...(accessChanged ? { access: toSend(access) } : {}) };
    if (Object.keys(change).length === 0) return onDone();
    setErrors({});
    try {
      await updateUser.mutateAsync(change);
      toast('Changes saved');
      onDone();
    } catch (error) {
      const fieldErrors = fieldErrorsOf(error);
      if (Object.keys(fieldErrors).length) setErrors(fieldErrors);
      else toast(messageOf(error), 'error');
    }
  }

  async function setActive(isActive: boolean) {
    try {
      await updateUser.mutateAsync({ isActive });
      toast(isActive ? `${user.name} can sign in again` : `${user.name} has been deactivated and signed out`);
      setConfirmDeactivate(false);
    } catch (error) {
      toast(messageOf(error), 'error');
    }
  }

  async function doReset() {
    const parsed = passwordRule.safeParse(tempPassword);
    if (!parsed.success) {
      setErrors({ temporaryPassword: parsed.error.issues[0]?.message ?? 'Invalid password' });
      return;
    }
    try {
      await resetPassword.mutateAsync(tempPassword);
      toast(`Password reset. ${user.name} has been signed out everywhere.`);
      setResetOpen(false);
    } catch (error) {
      toast(messageOf(error), 'error');
    }
  }

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-fg-muted">{user.email}</p>
          {user.isOwner && <Badge tone="info">Owner</Badge>}
          {!user.isActive && <Badge tone="danger">Inactive</Badge>}
          {user.mustChangePassword && <Badge tone="warning">Temporary password</Badge>}
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-fg-subtle">Last sign-in</dt>
            <dd className="text-fg">{formatDateTime(user.lastLoginAt)}</dd>
          </div>
          <div>
            <dt className="text-fg-subtle">Created</dt>
            <dd className="text-fg">{formatDateTime(user.createdAt)}</dd>
          </div>
        </dl>
        <FormField label="Full name" htmlFor="edit-name" error={errors.name}>
          <input id="edit-name" className={`${controlClass} w-full`} value={name} onChange={(event) => setName(event.target.value)} />
        </FormField>
      </section>

      {user.isOwner ? (
        <p className="rounded-lg border border-border bg-surface-muted p-4 text-sm text-fg-muted">The owner always has full access. Owner permissions cannot be restricted.</p>
      ) : isSelf ? (
        <p className="rounded-lg border border-border bg-surface-muted p-4 text-sm text-fg-muted">You can’t change your own role or permissions. Ask the owner if you need different access.</p>
      ) : (
        <section>
          <h3 className="mb-2 text-xs font-semibold text-neutral-700">Access</h3>
          <AccessEditor value={access} onChange={setAccess} roles={roles.data ?? []} branches={choices} />
          {errors.access && <p className="mt-1.5 text-xs text-danger">{errors.access}</p>}
        </section>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={save} loading={updateUser.isPending}>
          Save changes
        </Button>
      </div>

      {!locked && (
        <section className="space-y-3 rounded-xl border border-border p-4">
          <h3 className="text-sm font-semibold text-fg">Account access</h3>
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm text-fg">Active</p>
              <p className="text-xs text-fg-muted">Deactivating signs them out immediately and blocks sign-in.</p>
            </div>
            <Switch label="Active" checked={user.isActive} disabled={updateUser.isPending} onChange={(value) => (value ? void setActive(true) : setConfirmDeactivate(true))} />
          </div>
          <div className="border-t border-border pt-3">
            {resetOpen ? (
              <div className="space-y-3">
                <TemporaryPasswordField value={tempPassword} onChange={setTempPassword} error={errors.temporaryPassword} />
                <div className="flex justify-end gap-2">
                  <Button variant="secondary" size="sm" onClick={() => setResetOpen(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" onClick={doReset} loading={resetPassword.isPending}>
                    Reset password
                  </Button>
                </div>
              </div>
            ) : (
              <Button variant="secondary" size="sm" onClick={() => setResetOpen(true)}>
                <KeyRound className="size-3.5" aria-hidden />
                Reset password
              </Button>
            )}
          </div>
        </section>
      )}

      <ConfirmDialog
        open={confirmDeactivate}
        title={`Deactivate ${user.name}?`}
        message="They will be signed out on every device and won’t be able to sign in until reactivated. Their history is kept."
        confirmLabel="Deactivate"
        loading={updateUser.isPending}
        onConfirm={() => void setActive(false)}
        onCancel={() => setConfirmDeactivate(false)}
      />
    </div>
  );
}
