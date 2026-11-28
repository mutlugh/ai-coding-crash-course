import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "~/db";
import { CourseStatus, courses, purchases } from "~/db/schema";
import { PLATFORM_FEE_RATE } from "~/lib/analytics";

export type AnalyticsRange = "7d" | "30d" | "90d" | "all";

export function isAnalyticsRange(value: string | null): value is AnalyticsRange {
  return value === "7d" || value === "30d" || value === "90d" || value === "all";
}

function getCutoff(range: AnalyticsRange, now: Date): string | null {
  if (range === "all") return null;
  const days = Number(range.slice(0, -1));
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
}

export function getInstructorRevenueOverview(
  instructorId: number,
  range: AnalyticsRange,
  now = new Date()
) {
  const cutoff = getCutoff(range, now);
  const purchaseDate = sql<string>`substr(${purchases.createdAt}, 1, 10)`;
  const rows = db
    .select({
      date: purchaseDate,
      gross: sql<number>`coalesce(sum(${purchases.amountPaid}), 0)`,
    })
    .from(purchases)
    .innerJoin(courses, eq(purchases.courseId, courses.id))
    .where(
      and(
        eq(courses.instructorId, instructorId),
        cutoff ? gte(purchases.createdAt, cutoff) : undefined
      )
    )
    .groupBy(purchaseDate)
    .orderBy(purchaseDate)
    .all();

  const publishedCourseCount = db
    .select({ count: sql<number>`count(*)` })
    .from(courses)
    .where(
      and(
        eq(courses.instructorId, instructorId),
        eq(courses.status, CourseStatus.Published)
      )
    )
    .get()?.count ?? 0;

  const grossRevenue = rows.reduce((sum, row) => sum + row.gross, 0);
  const platformFee = Math.round(grossRevenue * PLATFORM_FEE_RATE);

  return {
    range,
    publishedCourseCount,
    grossRevenue,
    platformFee,
    netEarnings: grossRevenue - platformFee,
    revenueByDay: rows,
  };
}
