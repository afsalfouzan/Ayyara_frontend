import type { ReactNode } from 'react';
import { useSelection } from './branch-store';

const CHOOSE_BRANCH = 'Choose a branch to add or change';

/**
 * Wraps add and change controls: All branches is view only, so there they are switched off.
 * `quiet` leaves out the line of text, for a control repeated on every row of a list.
 */
export function BranchOnly({ children, quiet = false }: { children: ReactNode; quiet?: boolean }) {
  if (useSelection() !== 'all') return children;
  return (
    <div className={quiet ? 'inline-block' : 'flex flex-col items-start gap-1'} title={CHOOSE_BRANCH}>
      <div inert className="flex flex-wrap items-center gap-2 opacity-50">
        {children}
      </div>
      {!quiet && <p className="text-[11px] font-medium text-gray-500">{CHOOSE_BRANCH}</p>}
    </div>
  );
}
