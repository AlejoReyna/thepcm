export interface PhaseSummary {
  id: string;
  state: string;
  open: string[];
}
export function checkPhases(text: string): {
  errors: string[];
  warnings: string[];
  phases: PhaseSummary[];
  current: PhaseSummary | undefined;
};
