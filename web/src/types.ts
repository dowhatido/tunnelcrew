export type ViewMode = 'hybrid' | 'particle' | 'solid' | 'unfold2d';
export type RightTab = 'timeline' | 'vision' | 'report';
export type GradeFilter = 'all' | '5' | '4' | '3' | '1-2' | 'redline';
export type ReplaySpeed = '1' | '2' | 'instant';
export type DrawerSection = 'datasets' | 'photos' | 'history';

export interface DatasetSummary {
  dataset_id: string;
  name: string;
  description?: string;
  source?: string;
  is_builtin?: boolean;
  ring_count: number;
  ring_min: number;
  ring_max: number;
  all_rings: number[];
  record_count: number;
  outer_diameter_mm?: number;
  ring_width_mm?: number;
  joint_type?: string;
  input_sha256?: string;
  has_summary_metrics?: boolean;
  zero_value_count?: number;
  null_value_count?: number;
  missing_rate?: number;
  unknown_defect_count?: number;
  warnings?: string[];
}

export interface DemoPhotoItem {
  photo_id: string;
  title_zh: string;
  defect_category: string;
  defect_category_zh: string;
  demo_ring_id: number;
  segment_code: string;
  mm_per_pixel: number | null;
  width?: number;
  height?: number;
  hitl_expected: boolean;
  hitl_trigger_reason?: string;
  demo_purpose?: string;
  raw_url: string;
}

export interface VisionEvidence {
  photo_id: string;
  image_sha256?: string;
  ring_id: number;
  block_id: string;
  mm_per_pixel: number | null;
  raw_url: string;
  annotated_url?: string;
  detector_mode?: string;
  detector_mode_zh?: string;
  defect_type: string;
  defect_type_zh?: string;
  leakage_state?: number | null;
  bbox?: number[] | null;
  confidence: number;
  redline_flags: string[];
  visual_summary?: string;
  pixel_stats?: {
    mask_pixels?: number;
    area_ratio?: number;
    max_width_px?: number;
    bbox_length_px?: number;
  };
  measurements?: {
    width_mm?: number | null;
    length_m?: number | null;
    area_m2?: number | null;
    diameter_mm?: number | null;
    depth_mm?: number | null;
  };
  needs_confirm: boolean;
  confirm_reasons: string[];
  status: 'UPLOADED' | 'ANALYZING' | 'AUTO_ACCEPTED' | 'PENDING_CONFIRM' | 'CONFIRMED' | 'REJECTED';
  title_zh?: string;
  ledger_code?: string | null;
  confirmed_at?: string | null;
  confirm_note?: string | null;
}

export interface RingDefectItem {
  block_id: string;
  defect_type: string;
  grade: number;
  rule_id: string;
  detail: string;
  photo_id?: string | null;
}

export interface RedlineHit {
  ring_id: number;
  block_id: string;
  code: string;
  desc: string;
}

export interface RingEvalResult {
  ring_id: number;
  tmax: number;
  add_value: number;
  raw_thir: number;
  thir: number;
  formula: string;
  redline_triggered: boolean;
  redline_enforced?: boolean;
  redlines: RedlineHit[];
  defect_count: number;
  defects: RingDefectItem[];
}

export interface CountermeasureSection {
  start_ring: number;
  end_ring: number;
  ring_count: number;
  grade: number;
  maintenance_action?: string;
  maintenance_timing?: string;
}

export interface EvalResultBundle {
  rules_version: string;
  ring_count: number;
  outer_diameter_mm?: number;
  ring_width_mm?: number;
  ring_results: RingEvalResult[];
  countermeasure_sections: CountermeasureSection[];
  section_level: number;
  interval_level: number;
  redline_triggered: boolean;
  redline_hits: RedlineHit[];
  unknown_defects?: Array<{ ring_id: number; defect_type: string; note?: string }>;
  summary_estimated?: boolean;
  summary_estimation_note?: string;
  measures?: {
    maintenance_510?: { action?: string; timing?: string; [k: string]: unknown };
    operation_511?: { measure?: string; desc?: string; action?: string; [k: string]: unknown };
    single_508_top?: { action?: string; desc?: string; [k: string]: unknown };
  };
  cross_methods?: {
    cecs788?: {
      interval_level: number;
      grade_5_rings: number;
      grade_4_rings: number;
      grade_3_rings: number;
      section_count: number;
    };
    tsi?: {
      tsi: number;
      grade_label: string;
      cave_permille_D?: number;
      cave_input?: number;
      cave_unit?: string;
      unconverted_warning_tsi?: number | null;
      pls_refit?: {
        n_samples: number;
        n_components: number;
        intercept: number;
        coef: number[];
        r2: number;
      };
      inputs?: Record<string, number>;
    };
    cloud_copula?: {
      level: string;
      level_index: number;
      level_desc?: string;
      fused: number[];
      conflicts?: number[];
      high_conflict_warning?: boolean;
      secondary?: Record<string, { name: string; mass: number[]; theta_mass: number }>;
    };
  };
}

export interface SseEventEnvelope {
  seq: number;
  t: number;
  run_id: string;
  type: string;
  round: number;
  state: string;
  payload: Record<string, unknown>;
  msg: string;
}

export interface RunSummaryMetrics {
  ring_count?: number;
  interval_level?: number | null;
  section_level?: number | null;
  grade_5_rings?: number | null;
  grade_5_section?: string | null;
  tsi?: number | null;
  cloud_copula_level?: string | null;
  cloud_copula_top?: number | null;
  redline_triggered?: boolean;
  verify_passed?: boolean;
  result_sha256?: string;
}

export interface RunSummary {
  run_id: string;
  dataset_id: string;
  dataset_name?: string;
  input_sha256: string;
  rules_version: string;
  status: string;
  rounds: number;
  fault_mode?: string | null;
  started_at: string;
  ended_at?: string | null;
  duration_s?: number | null;
  is_archived?: number | boolean;
  is_preset?: number | boolean;
  preset_label?: string | null;
  summary?: RunSummaryMetrics;
  error_code?: string | null;
  error_message?: string | null;
  reviews?: ReviewDecisionItem[];
  vision_items?: VisionEvidence[];
}

export interface ReportAnchor {
  trace_id: string;
  label: string;
  value: string | number;
  rule_id?: string;
}

export interface ArtifactMeta {
  name: string;
  rel_path?: string;
  sha256: string;
  bytes: number;
  download_url?: string;
}

export interface LlmCallAudit {
  call_id: string;
  run_id?: string;
  round: number;
  agent_role: string;
  provider: string;
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
  latency_ms: number;
  status: string;
  error_code?: string | null;
  created_at?: string;
}

export interface RunDetailResponse {
  run: RunSummary;
  result?: EvalResultBundle | null;
  report_md?: string | null;
  report_anchors?: ReportAnchor[];
  verify_result?: Record<string, unknown> | null;
  vision_items?: VisionEvidence[];
  artifacts?: ArtifactMeta[];
  llm_calls?: LlmCallAudit[];
  events?: SseEventEnvelope[];
}

export interface TraceEntry {
  trace_id: string;
  scope?: string;
  ring_id?: number;
  start_ring?: number;
  end_ring?: number;
  label?: string;
  value: string | number;
  formula?: string;
  rule_id?: string;
  rule_title?: string;
  rule_source?: string;
  rule_page?: string;
  rule_excerpt?: string;
  code_start_line?: number;
  code_end_line?: number;
  code_snippet?: string;
  round_diff?: string;
  llm_call_ids?: string[];
  llm_calls?: LlmCallAudit[];
  event_seqs?: number[];
  photos?: VisionEvidence[];
  defects?: RingDefectItem[];
  redlines?: RedlineHit[];
}

export interface TraceResponse {
  run_id: string;
  rules_version?: string;
  traces: Record<string, TraceEntry>;
  code_lines?: string[];
  anchors?: Array<{ rule_id: string; start_line: number; end_line: number; snippet?: string }>;
}

export interface CodeRevisionItem {
  rev_id?: number;
  round: number;
  code_text: string;
  line_count: number;
  rule_anchors?: Array<{ rule_id: string; start_line: number; end_line: number }>;
  ast_passed: boolean;
  ast_errors?: Array<string | { line?: number; kind?: string; message?: string }>;
  diff_from_prev?: string;
  exit_code?: number | null;
  exec_ms?: number | null;
  created_at?: string;
}

export interface ReviewDecisionItem {
  round: number;
  verdict: string;
  error_code: string;
  root_cause: string;
  target_agent: string;
  fix_instructions: string;
}

export interface DiffResponse {
  run_id: string;
  revisions: CodeRevisionItem[];
  reviews: ReviewDecisionItem[];
}

export interface CompareRunsResponse {
  run_a: RunSummary;
  run_b: RunSummary;
  same_input_hash: boolean;
  same_result_hash: boolean;
  result_hash_a?: string;
  result_hash_b?: string;
  metrics_diff: Array<{
    key: string;
    label: string;
    val_a: string | number | null;
    val_b: string | number | null;
    abs_diff: number | null;
    match: boolean;
  }>;
  ring_mismatch_count: number;
  all_identical: boolean;
}

export interface ProviderItem {
  provider_id: string;
  name: string;
  base_url: string;
  model: string;
  supports_vision: boolean;
  requires_key: boolean;
  configured: boolean;
  key_masked?: string | null;
  key_source?: string | null;
  status: string;
  last_probe_at?: string | null;
  last_probe_msg?: string | null;
  circuit_open?: boolean;
  circuit_remaining_s?: number;
  consecutive_failures?: number;
}

export type RoleOverrideValue = string | { provider_id: string; model?: string } | null;

export interface ProvidersResponse {
  default_provider_id: string;
  providers: ProviderItem[];
  role_overrides: Record<string, RoleOverrideValue>;
  fallback_order?: string[];
  token_budget_per_run?: number;
  updated_at?: string;
  cleared_old_key?: boolean;
  message?: string;
}

export interface PlsRefitFeatureRow {
  key: string;
  label: string;
  unit: string;
  input_val: number | null;
  coef_40: number;
  coef_41: number | null;
  delta_coef: number | null;
}

export interface PlsRefitFit {
  n_samples: number;
  n_components: number;
  intercept: number;
  coef: number[];
  r2: number;
}

export interface PlsRefitResponse {
  rules_version: string;
  extra_tsr: number | null;
  inputs: Record<string, number> | null;
  baseline_40: PlsRefitFit;
  refit_41: PlsRefitFit | null;
  predicted_tsi_40: number | null;
  predicted_tsi_41: number | null;
  delta_r2: number | null;
  delta_intercept: number | null;
  features: PlsRefitFeatureRow[];
}

export interface StabilityBenchmarkEntry {
  trial: number;
  run_id: string;
  status: string;
  duration_s: number;
  interval_level: number | null;
  tsi: number | null;
  cloud_copula_level: string | null;
  grade_5_section: string | null;
  result_sha256: string;
}

export interface StabilityBenchmarkResponse {
  dataset_id: string;
  dataset_name: string;
  rules_version: string;
  repeats: number;
  all_identical: boolean;
  unique_hash_count: number;
  max_ring_mismatch: number;
  total_duration_s: number;
  runs: StabilityBenchmarkEntry[];
  benchmark_reference: {
    paper: string;
    baseline_finding: string;
    tunnelcrew_finding: string;
  };
}

export interface ProbeResponse {
  ok: boolean;
  provider_id: string;
  model: string;
  status: string;
  error_code?: string | null;
  latency_ms?: number | null;
  message: string;
  key_masked?: string | null;
}

export interface RulesResponse {
  version: string;
  title: string;
  source: string;
  versions?: string[];
  geometry_defaults: Record<string, unknown>;
  clauses: Record<string, { title: string; source: string; page: string; excerpt: string }>;
  defect_tables?: Record<
    string,
    {
      rule_id: string;
      unit: string;
      source: string;
      page?: string;
      intervals: Array<{ grade: number; min: number; max: number | null; min_inc?: boolean; max_inc?: boolean }>;
    }
  >;
  thir?: Record<string, unknown>;
  measures?: Record<string, unknown>;
  redlines_5012?: { items?: Record<string, string>; [k: string]: unknown };
}

export interface LiveRingGrade {
  ring_id: number;
  thir: number;
  redline_triggered?: boolean;
}
