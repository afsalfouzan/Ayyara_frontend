import type { ReactNode } from 'react';
import { useSelection } from './branch-store';

/** Wraps add and change controls: All branches is view only, so there they are switched off. */
export function BranchOnly({ children }: { children: ReactNode }) {
  if (useSelection() !== 'all') return children;
  return (
    <div className="flex flex-col items-start gap-1" title="Choose a branch to add or change">
      <div inert className="flex flex-wrap items-center gap-2 opacity-50">
        {children}
      </div>
      <p className="text-[11px] font-medium text-gray-500">Choose a branch to add or change</p>
    </div>
  );
}
