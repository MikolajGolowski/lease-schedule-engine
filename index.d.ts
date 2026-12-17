export type EscalationType = "fixed_pct" | "stepped" | "cpi_u";
export type MilestoneStatus = "OPEN NOW" | "DUE < 90D" | "SCHEDULED" | "EXPIRED" | "ACKED" | "ESCALATED";
export type MilestoneKey =
  | "option_window_opens"
  | "option_hard_cutoff"
  | "next_rent_step_up"
  | "cam_audit_deadline"
  | "lease_expiration";

export interface SteppedRentEntry {
  start_year?: number;
  from_month?: number;
  monthly_rent: number;
}

export interface LeaseInput {
  lease_id?: string;
  lease_name: string;
  landlord?: string;
  location?: string;
  start_date: string;
  end_date: string;
  monthly_rent: number;
  free_rent_months?: number;
  escalation_type: EscalationType;
  annual_escalation_pct?: number;
  cpi_estimate_pct?: number;
  cpi_floor_pct?: number;
  cpi_cap_pct?: number;
  stepped_schedule?: SteppedRentEntry[];
  option_earliest_days?: number;
  option_latest_days?: number;
  option_periods?: number;
  option_term_years?: number;
  cam_audit_days?: number;
  annual_cam_estimate?: number;
  discount_rate_pct?: number;
  owner_name?: string;
  notes?: string;
}

export interface NormalizedLease extends LeaseInput {
  lease_id: string;
  free_rent_months: number;
  annual_escalation_pct: number;
  cpi_estimate_pct: number;
  cpi_floor_pct: number;
  cpi_cap_pct: number;
  effective_annual_pct: number;
  stepped_schedule: Array<{ from_month: number; monthly_rent: number }>;
  option_earliest_days: number;
  option_latest_days: number;
  option_periods: number;
  option_term_years: number;
  cam_audit_days: number;
  annual_cam_estimate: number;
  discount_rate_pct: number;
  owner_name: string;
}

export interface CriticalMilestone {
  lease_id: string;
  lease_name: string;
  key: MilestoneKey;
  label: string;
  date: string;
  days_left: number;
  status: MilestoneStatus;
  detail: string;
  owner_name: string;
}

export interface YearlyScheduleRow {
  lease_year: number;
  period_start: string;
  period_end: string;
  months_in_year: number;
  monthly_cash_rent: number;
  annual_cash_rent: number;
  annual_straight_line_rent: number;
  deferred_rent_delta: number;
  cumulative_cash_rent: number;
  ending_lease_liability: number;
  ending_rou_asset: number;
}

export interface LeaseCalculationResult {
  as_of_date: string;
  lease: NormalizedLease;
  term_months: number;
  term_days: number;
  current_monthly_rent: number;
  current_annual_rent: number;
  total_cash_rent: number;
  monthly_straight_line_rent: number;
  initial_pv_liability: number;
  initial_rou_asset: number;
  free_rent_savings: number;
  milestones: CriticalMilestone[];
  next_critical_milestone: CriticalMilestone | null;
  yearly_schedule: YearlyScheduleRow[];
  five_year_schedule: YearlyScheduleRow[];
  disclaimer: string;
}

export interface RolloverYearBucket {
  year: number;
  expiring_leases: number;
  expiring_annual_rent: number;
  pct_of_portfolio_rent: number;
  high_concentration: boolean;
  lease_names: string[];
}

export interface CamMatrixRow {
  lease_id: string;
  lease_name: string;
  owner_name: string;
  cam_audit_days: number;
  annual_cam_estimate: number;
  next_cam_deadline: string;
  days_left: number;
  status: MilestoneStatus;
}

export interface PortfolioAnalysisResult {
  as_of_date: string;
  summary: {
    total_leases: number;
    active_leases: number;
    total_annual_base_rent: number;
    total_remaining_cash_commitment: number;
    expiring_within_24_months: number;
    expiring_24m_annual_rent: number;
    open_option_windows: number;
    due_within_90_days: number;
  };
  rollover_stacking: RolloverYearBucket[];
  all_deadlines: CriticalMilestone[];
  top_urgent_deadlines: CriticalMilestone[];
  cam_matrix: CamMatrixRow[];
  leases: LeaseCalculationResult[];
  disclaimer: string;
}

export interface RentRollParseResult {
  ok: boolean;
  leases: NormalizedLease[];
  issues: Array<{ field: string; message: string; row?: number }>;
  rowsProcessed: number;
}

export const NON_CPA_DISCLAIMER: string;
export const SINGLE_LEASE_FIXTURES: readonly {
  id: string;
  shortLabel: string;
  description: string;
  lease: LeaseInput;
}[];
export const SAMPLE_PORTFOLIO_12: readonly LeaseInput[];

export function isValidIsoDate(input: string): boolean;
export function addDays(iso: string, deltaDays: number): string;
export function addMonths(iso: string, deltaMonths: number): string;
export function diffDays(fromIso: string, toIso: string): number;
export function leaseTermMonths(startIso: string, endIso: string): number;
export function validateLeaseInput(raw: unknown, rowIndex?: number): {
  ok: boolean;
  lease?: NormalizedLease;
  issues: Array<{ field: string; message: string; row?: number }>;
};
export function calculateLease(input: LeaseInput | NormalizedLease, asOfDate?: string): LeaseCalculationResult;
export function analyzePortfolio(leases: Array<LeaseInput | NormalizedLease>, asOfDate?: string): PortfolioAnalysisResult;
export function buildIcsCalendar(calculations: LeaseCalculationResult[], options?: {
  calendarName?: string;
  alarmThresholdsDays?: number[];
  ackedKeys?: Set<string>;
  dtStamp?: string;
}): string;
export function buildSingleLeaseIcs(calc: LeaseCalculationResult): string;
export function parseRentRollCsv(csvText: string, maxLeases?: number): RentRollParseResult;
export function parseRentRollXlsx(bytes: Uint8Array, maxLeases?: number): Promise<RentRollParseResult>;
export function parseRentRollBytes(bytes: Uint8Array, filename?: string, maxLeases?: number): Promise<RentRollParseResult>;
export function generateRentRollTemplateCsv(): string;
export function generateRentRollTemplateXlsx(): Uint8Array;
export function generateAuditWorkbookXlsx(portfolio: PortfolioAnalysisResult): Uint8Array;
export function renderRolloverSvg(buckets: RolloverYearBucket[]): string;
export function renderAuditReportHtml(portfolio: PortfolioAnalysisResult): string;
export function buildAuditPackZip(portfolio: PortfolioAnalysisResult): Uint8Array;
export function validateWebhookUrl(rawUrl: unknown): {
  ok: boolean;
  normalizedUrl?: string;
  provider?: "slack" | "teams" | "generic";
  error?: string;
};
