import { Form, data, isRouteErrorResponse } from "react-router";
import type { Route } from "./+types/instructor.analytics";
import { AlertTriangle, ChartNoAxesCombined } from "lucide-react";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { requireInstructorOrAdmin } from "~/lib/access.server";
import {
  getInstructorRevenueOverview,
  isAnalyticsRange,
  type AnalyticsRange,
} from "~/services/analyticsService";

const RANGE_LABELS: Record<AnalyticsRange, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  all: "All time",
};

export function meta() {
  return [
    { title: "Analytics — Cadence" },
    { name: "description", content: "Revenue overview for your courses" },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { userId } = await requireInstructorOrAdmin(request);
  const url = new URL(request.url);
  const range = isAnalyticsRange(url.searchParams.get("range"))
    ? (url.searchParams.get("range") as AnalyticsRange)
    : "30d";

  return getInstructorRevenueOverview(userId, range);
}

function formatMoney(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

function RevenueChart({ data }: { data: { date: string; gross: number }[] }) {
  if (data.length === 0 || data.every((point) => point.gross === 0)) {
    return (
      <div className="flex h-56 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
        No purchases in this time range yet.
      </div>
    );
  }

  const width = 760;
  const height = 230;
  const padX = 28;
  const padY = 20;
  const max = Math.max(...data.map((point) => point.gross));
  const points = data.map((point, index) => {
    const x =
      data.length === 1
        ? width / 2
        : padX + (index / (data.length - 1)) * (width - padX * 2);
    const y = height - padY - (point.gross / max) * (height - padY * 2);
    return `${x},${y}`;
  });
  const labelIndexes = [...new Set([0, Math.floor((data.length - 1) / 2), data.length - 1])];

  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Gross revenue over time: ${data.map((point) => `${point.date}, ${formatMoney(point.gross)}`).join("; ")}`}
        className="h-56 w-full overflow-visible"
      >
        <line x1={padX} x2={width - padX} y1={height - padY} y2={height - padY} className="stroke-border" />
        <polyline
          fill="none"
          stroke="var(--color-chart-1)"
          strokeWidth="3"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={points.join(" ")}
        />
        {data.map((point, index) => {
          const [x, y] = points[index].split(",").map(Number);
          return <circle key={point.date} cx={x} cy={y} r="3.5" fill="var(--color-chart-1)" />;
        })}
      </svg>
      <div className="flex justify-between px-7 text-xs text-muted-foreground">
        {labelIndexes.map((index) => (
          <span key={data[index].date}>
            {new Date(`${data[index].date}T00:00:00`).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: data.length > 90 ? "2-digit" : undefined,
            })}
          </span>
        ))}
      </div>
      <p className="sr-only">{data.map((point) => `${point.date}: ${formatMoney(point.gross)}`).join(". ")}</p>
    </div>
  );
}

export function HydrateFallback() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6 lg:p-8" aria-label="Loading analytics">
      <div>
        <Skeleton className="h-9 w-48" />
        <Skeleton className="mt-2 h-5 w-64" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((item) => <Skeleton key={item} className="h-32 rounded-xl" />)}
      </div>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}

export default function InstructorAnalytics({ loaderData }: Route.ComponentProps) {
  const { range, publishedCourseCount, grossRevenue, platformFee, netEarnings, revenueByDay } = loaderData;

  return (
    <div className="mx-auto max-w-7xl p-6 lg:p-8">
      <nav className="mb-6 text-sm text-muted-foreground" aria-label="Breadcrumb">
        <span>Instructor</span><span className="mx-2">/</span><span className="text-foreground">Analytics</span>
      </nav>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Analytics</h1>
          <p className="mt-1 text-muted-foreground">Revenue overview across your courses</p>
        </div>
        <Form method="get" className="flex items-center gap-3">
          <label htmlFor="analytics-range" className="text-sm font-medium">Time range</label>
          <select
            id="analytics-range"
            name="range"
            defaultValue={range}
            onChange={(event) => event.currentTarget.form?.requestSubmit()}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            {Object.entries(RANGE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </Form>
      </div>

      {publishedCourseCount === 0 ? (
        <div className="flex min-h-72 flex-col items-center justify-center rounded-xl border border-dashed px-6 text-center">
          <ChartNoAxesCombined className="mb-4 size-10 text-muted-foreground/60" />
          <h2 className="text-lg font-semibold">Publish your first course to see analytics</h2>
          <p className="mt-2 max-w-md text-sm text-muted-foreground">
            Revenue insights will appear here after you have a published course and purchases.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-3">
            {[
              { label: "Gross revenue", amount: grossRevenue, help: "Total amounts paid for course purchases" },
              { label: "Platform fee (20%)", amount: platformFee, help: "Calculated platform fee; not a payout" },
              { label: "Net earnings", amount: netEarnings, help: "Gross revenue after the platform fee; not a payout" },
            ].map((metric) => (
              <Card key={metric.label}>
                <CardHeader className="pb-2">
                  <div className="text-sm font-medium text-muted-foreground">{metric.label}</div>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center gap-2 text-2xl font-bold">
                    {formatMoney(metric.amount)}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{metric.help}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <h2 className="text-lg font-semibold">Revenue over time</h2>
              <p className="text-sm text-muted-foreground">
                Gross revenue by purchase date · {RANGE_LABELS[range]} · amounts shown in USD
              </p>
            </CardHeader>
            <CardContent>
              <RevenueChart data={revenueByDay} />
            </CardContent>
          </Card>
          <p className="text-xs text-muted-foreground">
            Revenue reflects recorded purchase amounts. No refunds or payouts are recorded in this view.
          </p>
        </div>
      )}
    </div>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const status = isRouteErrorResponse(error) ? error.status : 500;
  const message = isRouteErrorResponse(error)
    ? (typeof error.data === "string" ? error.data : error.statusText)
    : "Analytics could not be loaded. Please try again.";
  return (
    <div className="mx-auto flex min-h-72 max-w-2xl flex-col items-center justify-center p-6 text-center">
      <AlertTriangle className="mb-4 size-10 text-destructive" />
      <h1 className="text-2xl font-bold">{status === 401 ? "Sign in required" : status === 403 ? "Access denied" : "Analytics unavailable"}</h1>
      <p className="mt-2 text-muted-foreground">{message}</p>
    </div>
  );
}
