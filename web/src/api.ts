import type {
  CompareRunsResponse,
  DatasetSummary,
  DemoPhotoItem,
  DiffResponse,
  PlsRefitResponse,
  ProbeResponse,
  ProvidersResponse,
  ReplaySpeed,
  RoleOverrideValue,
  RulesResponse,
  RunDetailResponse,
  RunSummary,
  SseEventEnvelope,
  StabilityBenchmarkResponse,
  TraceResponse,
  VisionEvidence,
} from './types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let message = '服务暂未正常响应，请稍后重试或切换离线回放';
    try {
      const data = await res.json();
      if (typeof data?.detail === 'string') {
        message = data.detail;
      } else if (typeof data?.detail?.message === 'string') {
        const errs = Array.isArray(data?.detail?.errors) ? data.detail.errors : [];
        const hint = errs
          .slice(0, 2)
          .map((e: { row?: number; reason?: string }) =>
            e?.row ? `第 ${e.row} 行：${e.reason || ''}` : e?.reason || ''
          )
          .filter(Boolean)
          .join('；');
        message = hint ? `${data.detail.message}（${hint}）` : data.detail.message;
      } else if (typeof data?.message === 'string') {
        message = data.message;
      }
    } catch {
      // keep default chinese error message
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export async function fetchRules(version?: string): Promise<RulesResponse> {
  const query = version ? `?version=${encodeURIComponent(version)}` : '';
  return requestJson<RulesResponse>(`/api/rules${query}`);
}

export async function fetchDatasets(): Promise<DatasetSummary[]> {
  const raw = await requestJson<{ datasets: DatasetSummary[] }>('/api/datasets');
  return raw.datasets ?? [];
}

export async function uploadDataset(
  file: File,
  options?: { name?: string; outer_diameter_mm?: number; joint_type?: 'staggered' | 'straight' }
): Promise<DatasetSummary> {
  const form = new FormData();
  form.append('file', file);
  if (options?.name) form.append('name', options.name);
  if (options?.outer_diameter_mm) form.append('outer_diameter_mm', String(options.outer_diameter_mm));
  if (options?.joint_type) form.append('joint_type', options.joint_type);
  const raw = await requestJson<{ dataset: DatasetSummary }>('/api/datasets', {
    method: 'POST',
    body: form,
  });
  return raw.dataset;
}

export async function fetchDemoPhotos(): Promise<DemoPhotoItem[]> {
  const raw = await requestJson<{ photos: DemoPhotoItem[] }>('/api/demo-photos');
  return raw.photos ?? [];
}

export async function analyzeDemoPhoto(params: {
  demo_photo_id: string;
  ring_id?: number;
  block_id?: string;
  mm_per_pixel?: number | null;
}): Promise<VisionEvidence> {
  return requestJson<VisionEvidence>('/api/vision/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
}

export async function analyzeUploadedPhoto(params: {
  file: File;
  ring_id: number;
  block_id: string;
  mm_per_pixel?: number | null;
  auto_accept?: boolean;
}): Promise<VisionEvidence> {
  const form = new FormData();
  form.append('file', params.file);
  form.append('ring_id', String(params.ring_id));
  form.append('block_id', params.block_id);
  if (params.mm_per_pixel !== undefined && params.mm_per_pixel !== null && !Number.isNaN(params.mm_per_pixel)) {
    form.append('mm_per_pixel', String(params.mm_per_pixel));
  }
  if (params.auto_accept) {
    form.append('auto_accept', 'true');
  }
  return requestJson<VisionEvidence>('/api/vision/analyze', {
    method: 'POST',
    body: form,
  });
}

export async function fetchRuns(
  includeArchived = false
): Promise<{ runs: RunSummary[]; active_run_id: string | null }> {
  const query = includeArchived ? '?include_archived=true' : '';
  const raw = await requestJson<{ runs: RunSummary[]; active_run_id?: string | null }>(`/api/runs${query}`);
  return {
    runs: raw.runs ?? [],
    active_run_id: raw.active_run_id ?? null,
  };
}

export async function archiveRun(
  runId: string,
  archived: boolean
): Promise<{ run_id: string; is_archived: boolean }> {
  return requestJson(`/api/runs/${encodeURIComponent(runId)}/archive`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ archived }),
  });
}

export async function createRun(payload: {
  dataset_id: string;
  rules_version?: string;
  photo_ids: string[];
  fault_mode?: string;
  auto_accept_vision?: boolean;
}): Promise<{ run_id: string; status: string; dataset_id: string; rules_version: string; fault_mode: string }> {
  return requestJson('/api/runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function fetchRunDetail(runId: string): Promise<RunDetailResponse> {
  return requestJson<RunDetailResponse>(`/api/runs/${encodeURIComponent(runId)}/detail`);
}

export async function confirmVision(
  runId: string,
  decisions: Array<{
    photo_id: string;
    action: 'confirm' | 'reject' | 'reopen';
    defect_type?: string;
    leakage_state?: number | null;
    mm_per_pixel?: number | null;
    width_mm?: number | null;
    length_m?: number | null;
    area_m2?: number | null;
    diameter_mm?: number | null;
    depth_mm?: number | null;
    redline_code?: string | null;
    note?: string;
  }>
): Promise<{ run_id: string; status: string; remaining_pending: number; vision_items: VisionEvidence[] }> {
  return requestJson(`/api/runs/${encodeURIComponent(runId)}/confirm-vision`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decisions }),
  });
}

export async function cancelRun(runId: string): Promise<{ run_id: string; status: string; message: string }> {
  return requestJson(`/api/runs/${encodeURIComponent(runId)}/cancel`, {
    method: 'POST',
  });
}

export async function fetchRunTrace(runId: string): Promise<TraceResponse> {
  return requestJson<TraceResponse>(`/api/runs/${encodeURIComponent(runId)}/trace`);
}

export async function fetchRunDiff(runId: string): Promise<DiffResponse> {
  return requestJson<DiffResponse>(`/api/runs/${encodeURIComponent(runId)}/diff`);
}

export async function compareRuns(runA: string, runB: string): Promise<CompareRunsResponse> {
  return requestJson<CompareRunsResponse>(
    `/api/runs/compare?run_a=${encodeURIComponent(runA)}&run_b=${encodeURIComponent(runB)}`
  );
}

export async function runStabilityBenchmark(payload: {
  dataset_id: string;
  rules_version?: string;
  repeats?: number;
}): Promise<StabilityBenchmarkResponse> {
  return requestJson<StabilityBenchmarkResponse>('/api/runs/stability-benchmark', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function refitTsiPls(payload: {
  run_id?: string;
  dataset_id?: string;
  rules_version?: string;
  extra_tsr: number;
  inputs?: Record<string, number>;
}): Promise<PlsRefitResponse> {
  return requestJson<PlsRefitResponse>('/api/methods/tsi-pls-refit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function getArtifactDownloadUrl(runId: string, name: string): string {
  return `/api/runs/${encodeURIComponent(runId)}/artifacts/${encodeURIComponent(name)}`;
}

export async function fetchProviders(): Promise<ProvidersResponse> {
  return requestJson<ProvidersResponse>('/api/providers');
}

export async function saveProviders(payload: {
  default_provider_id?: string;
  provider_id: string;
  base_url?: string;
  model?: string;
  api_key?: string;
  revoke_key?: boolean;
  role_overrides?: Record<string, RoleOverrideValue>;
  fallback_order?: string[];
  token_budget_per_run?: number;
  reset_circuit?: boolean;
}): Promise<ProvidersResponse> {
  return requestJson<ProvidersResponse>('/api/providers', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function probeProvider(payload: {
  provider_id: string;
  base_url?: string;
  model?: string;
  api_key?: string;
}): Promise<ProbeResponse> {
  return requestJson<ProbeResponse>('/api/providers/probe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function getRunEventsUrl(runId: string, lastEventId?: number): string {
  const base = `/api/runs/${encodeURIComponent(runId)}/events`;
  if (typeof lastEventId === 'number' && Number.isFinite(lastEventId) && lastEventId > 0) {
    return `${base}?last_event_id=${Math.floor(lastEventId)}`;
  }
  return base;
}

export function getRunReplayUrl(runId: string, speed: ReplaySpeed): string {
  return `/api/runs/${encodeURIComponent(runId)}/replay?speed=${encodeURIComponent(speed)}`;
}

const SSE_RETRY_DELAYS_MS = [800, 1600, 3000, 5000] as const;

function appendLastEventId(rawUrl: string, lastSeq: number): string {
  if (!Number.isFinite(lastSeq) || lastSeq <= 0) return rawUrl;
  try {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'http://localhost';
    const parsed = new URL(rawUrl, origin);
    parsed.searchParams.set('last_event_id', String(Math.floor(lastSeq)));
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    const sep = rawUrl.includes('?') ? '&' : '?';
    return `${rawUrl}${sep}last_event_id=${Math.floor(lastSeq)}`;
  }
}

export function subscribeEventStream(
  url: string,
  handlers: {
    onEvent: (ev: SseEventEnvelope) => void;
    onDone?: () => void;
    onError?: (err: string) => void;
    initialLastEventId?: number;
  }
): () => void {
  const isReplayStream = url.includes('/replay');
  let closed = false;
  let retryCount = 0;
  let retryTimer: number | null = null;
  let es: EventSource | null = null;
  let lastSeq =
    typeof handlers.initialLastEventId === 'number' &&
    Number.isFinite(handlers.initialLastEventId) &&
    handlers.initialLastEventId > 0
      ? Math.floor(handlers.initialLastEventId)
      : 0;

  try {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'http://localhost';
    const initSeq = Number(new URL(url, origin).searchParams.get('last_event_id'));
    if (Number.isFinite(initSeq) && initSeq > lastSeq) {
      lastSeq = Math.floor(initSeq);
    }
  } catch {
    // ignore malformed relative url
  }

  const clearRetryTimer = () => {
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const knownTypes = [
    'run.started',
    'input.validated',
    'vision.pending',
    'vision.confirmed',
    'vision.rejected',
    'plan.created',
    'code.generated',
    'static.checked',
    'exec.done',
    'verify.result',
    'route.rejected',
    'report.ready',
    'deliver.done',
    'run.failed',
    'run.cancelled',
    'replay.done',
  ];

  const connect = (targetUrl: string) => {
    if (closed) return;
    if (es) {
      es.close();
      es = null;
    }
    const nextEs = new EventSource(targetUrl);
    es = nextEs;

    const parseAndDispatch = (rawData: string) => {
      if (closed || es !== nextEs || !rawData) return;
      try {
        const parsed = JSON.parse(rawData) as SseEventEnvelope;
        if (parsed && typeof parsed.type === 'string') {
          retryCount = 0;
          if (typeof parsed.seq === 'number' && Number.isFinite(parsed.seq) && parsed.seq > lastSeq) {
            lastSeq = Math.floor(parsed.seq);
          }
          handlers.onEvent(parsed);
          if (
            parsed.type === 'deliver.done' ||
            parsed.type === 'run.failed' ||
            parsed.type === 'run.cancelled' ||
            parsed.type === 'replay.done'
          ) {
            closed = true;
            clearRetryTimer();
            nextEs.close();
            if (es === nextEs) es = null;
            handlers.onDone?.();
          }
        }
      } catch {
        // ignore heartbeat frames
      }
    };

    nextEs.onopen = () => {
      if (closed || es !== nextEs) return;
      retryCount = 0;
    };

    nextEs.onmessage = (e) => {
      parseAndDispatch(e.data);
    };

    for (const evType of knownTypes) {
      nextEs.addEventListener(evType, (e: Event) => {
        const me = e as MessageEvent;
        parseAndDispatch(me.data);
      });
    }

    nextEs.onerror = () => {
      if (closed || es !== nextEs) return;
      nextEs.close();
      if (es === nextEs) es = null;

      // 实时 /events 流支持最多 4 次指数退避断线重连（携带 last_event_id 续接）；回放流断连即直接收口
      if (!isReplayStream && retryCount < SSE_RETRY_DELAYS_MS.length) {
        const delay = SSE_RETRY_DELAYS_MS[retryCount];
        retryCount += 1;
        clearRetryTimer();
        retryTimer = window.setTimeout(() => {
          retryTimer = null;
          if (!closed) {
            connect(appendLastEventId(url, lastSeq));
          }
        }, delay);
        return;
      }

      closed = true;
      clearRetryTimer();
      handlers.onError?.('实时连接已结束或断开，正在同步最新评估状态');
    };
  };

  connect(url);

  return () => {
    closed = true;
    clearRetryTimer();
    if (es) {
      es.close();
      es = null;
    }
  };
}
