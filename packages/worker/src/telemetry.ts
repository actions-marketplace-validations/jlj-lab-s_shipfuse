/**
 * JLJ ShipFuse — Privacy-Safe First-Party Daily Funnel & Retention Telemetry (Cloudflare KV)
 * Zero IPs, zero PII, zero cookies stored in KV. Only daily aggregate counters.
 */

export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export interface DailyStats {
  date: string;
  humanViews: number;
  returningUsers: number;
  toolRuns: number;
  fileDrops: number;
  exportsDownloaded: number;
  mcpCalls: number;
  checkoutClicks: number;
}

export type MetricKey = keyof Omit<DailyStats, 'date'>;

const BOT_UA_RE =
  /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|whatsapp|telegram|discord|curl|wget|python-requests|go-http-client|headless|lighthouse|pingdom|uptimerobot|statuscake|monitor|jlj-lab-os/i;

export function isLikelyBotUserAgent(req: Request): boolean {
  const ua = req.headers.get('user-agent') || '';
  return Boolean(ua) && BOT_UA_RE.test(ua);
}

export function isLikelyHumanRequest(req: Request): boolean {
  const ua = req.headers.get('user-agent') || '';
  if (!ua || BOT_UA_RE.test(ua)) return false;
  const accept = req.headers.get('accept') || '';
  return accept.includes('text/html') || accept === '*/*';
}

export function todayUtcIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function emptyDay(date: string): DailyStats {
  return {
    date,
    humanViews: 0,
    returningUsers: 0,
    toolRuns: 0,
    fileDrops: 0,
    exportsDownloaded: 0,
    mcpCalls: 0,
    checkoutClicks: 0
  };
}

export async function recordMetric(
  kv: KVNamespaceLike | undefined,
  slug: string,
  metric: MetricKey,
  delta = 1
): Promise<void> {
  if (!kv) return;
  const date = todayUtcIso();
  const key = `stats:${slug}:${date}`;
  try {
    const raw = await kv.get(key);
    const current: DailyStats = raw ? { ...emptyDay(date), ...JSON.parse(raw) } : emptyDay(date);
    current[metric] = (current[metric] || 0) + delta;
    await kv.put(key, JSON.stringify(current), { expirationTtl: 90 * 86400 });
  } catch {
    // Non-blocking telemetry: never fail product requests on KV hiccups
  }
}

export async function getPublicPulse(kv: KVNamespaceLike | undefined, slug: string, days = 7) {
  const safeDays = Math.min(30, Math.max(1, Math.floor(days || 7)));
  const dates: string[] = [];
  const now = new Date();
  for (let i = safeDays - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000);
    dates.push(d.toISOString().slice(0, 10));
  }

  const daily: DailyStats[] = await Promise.all(
    dates.map(async (date) => {
      if (!kv) return emptyDay(date);
      try {
        const raw = await kv.get(`stats:${slug}:${date}`);
        return raw ? { ...emptyDay(date), ...JSON.parse(raw), date } : emptyDay(date);
      } catch {
        return emptyDay(date);
      }
    })
  );

  const totals: Omit<DailyStats, 'date'> = {
    humanViews: 0,
    returningUsers: 0,
    toolRuns: 0,
    fileDrops: 0,
    exportsDownloaded: 0,
    mcpCalls: 0,
    checkoutClicks: 0
  };

  for (const d of daily) {
    totals.humanViews += d.humanViews;
    totals.returningUsers += d.returningUsers;
    totals.toolRuns += d.toolRuns;
    totals.fileDrops += d.fileDrops;
    totals.exportsDownloaded += d.exportsDownloaded;
    totals.mcpCalls += d.mcpCalls;
    totals.checkoutClicks += d.checkoutClicks;
  }

  return { ok: true, slug, days: safeDays, totals, daily };
}

export function mapClientEventToMetric(eventName: string): MetricKey | null {
  switch (eventName) {
    case 'page_view':
      return 'humanViews';
    case 'returning_visit':
      return 'returningUsers';
    case 'file_drop':
      return 'fileDrops';
    case 'export_download':
      return 'exportsDownloaded';
    case 'checkout_click':
      return 'checkoutClicks';
    default:
      return null;
  }
}
