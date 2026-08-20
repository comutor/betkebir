// Moved to shared/marketDisplay.ts so the SERVER can snapshot the same
// customer-facing descriptions at bet placement. This re-export keeps every
// existing client import working unchanged.
export {
  formatBetSelection,
  describeSelection,
  marketLabelOf,
  periodOf,
} from '@shared/marketDisplay';
export type { SelectionLike, FormatOptions, SelectionDescription } from '@shared/marketDisplay';
