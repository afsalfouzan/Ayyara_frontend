import { Select } from '@/components/ui/controls';
import { useBranch } from './useBranch';

/** All branches: narrows a list to one branch. Render it only there. */
export function BranchFilter({ value, onChange, className }: { value: number | null; onChange: (branchId: number | null) => void; className?: string }) {
  const { branches } = useBranch();
  return (
    <Select aria-label="Branch" className={className} value={value ?? ''} onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}>
      <option value="">Every branch</option>
      {branches.map((branch) => (
        <option key={branch.id} value={branch.id}>
          {branch.name}
          {branch.isActive ? '' : ' (closed)'}
        </option>
      ))}
    </Select>
  );
}
