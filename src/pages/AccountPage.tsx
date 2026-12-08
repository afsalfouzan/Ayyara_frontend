import { Badge } from '@/components/ui/Badge';
import { PageHeader } from '@/components/ui/PageHeader';
import { Panel, PanelHeader } from '@/components/ui/Panel';
import { toast } from '@/components/ui/Toast';
import { ChangePasswordForm } from '@/features/account/ChangePasswordForm';
import { useSession, type SessionUser } from '@/features/auth/session';
import { roleIn } from '@/features/branches/useBranch';
import { DeviceAlerts } from '@/features/push/DeviceAlerts';

/** Combined access is one role everywhere; chosen branches each have their own. */
function RoleAndAccess({ user }: { user: SessionUser }) {
  const open = (user.branches ?? []).filter((branch) => branch.isActive);
  if (user.isOwner || user.isCombined || open.length === 0) {
    const count = user.allPermissions?.length ?? user.permissions.length;
    return (
      <>
        <div>
          <dt className="text-fg-subtle">Role</dt>
          <dd className="mt-1">
            <Badge tone={user.isOwner ? 'info' : 'neutral'}>{user.role}</Badge>
          </dd>
        </div>
        <div>
          <dt className="text-fg-subtle">Access</dt>
          <dd className="mt-0.5 text-fg">{user.isOwner ? 'Full access to every module' : `${count} permissions, in all branches`}</dd>
        </div>
      </>
    );
  }
  return (
    <div>
      <dt className="text-fg-subtle">Role and access</dt>
      {open.map((branch) => {
        const role = roleIn(user, branch);
        return (
          <dd key={branch.id} className="mt-1.5 flex flex-wrap items-center gap-2 text-fg">
            <span className="font-semibold">{branch.name}</span>
            {role && <Badge>{role}</Badge>}
            <span className="text-fg-muted">{branch.permissions.length} permissions</span>
          </dd>
        );
      })}
    </div>
  );
}

export default function AccountPage() {
  const { user } = useSession();
  if (!user) return null;
  return (
    <div className="space-y-6">
      <PageHeader title="Account & security" description="Your profile and sign-in settings." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel>
          <PanelHeader title="Profile" />
          <dl className="space-y-4 p-5 text-sm">
            <div>
              <dt className="text-fg-subtle">Name</dt>
              <dd className="mt-0.5 text-fg">{user.name}</dd>
            </div>
            <div>
              <dt className="text-fg-subtle">Email</dt>
              <dd className="mt-0.5 text-fg">{user.email}</dd>
            </div>
            <RoleAndAccess user={user} />
          </dl>
        </Panel>
        <Panel>
          <PanelHeader title="Change password" />
          <div className="p-5">
            <ChangePasswordForm onSuccess={() => toast('Password updated. Other devices have been signed out.')} />
          </div>
        </Panel>
        <Panel className="lg:col-span-2">
          <PanelHeader title="Alerts" />
          <DeviceAlerts />
        </Panel>
      </div>
    </div>
  );
}
