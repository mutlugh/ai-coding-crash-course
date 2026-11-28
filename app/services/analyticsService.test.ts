import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";

let testDb: ReturnType<typeof createTestDb>;

vi.mock("~/db", () => ({
  get db() {
    return testDb;
  },
}));

import { getInstructorRevenueOverview } from "./analyticsService";

describe("analyticsService revenue overview", () => {
  beforeEach(() => {
    testDb = createTestDb();
  });

  it("includes a purchase exactly at the range cutoff and excludes the moment before it", () => {
    const { instructor, course, user } = seedBaseData(testDb);
    const now = new Date("2026-11-28T12:00:00.000Z");
    const cutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    testDb.insert(schema.purchases).values([
      {
        userId: user.id,
        courseId: course.id,
        amountPaid: 1000,
        createdAt: new Date(cutoff.getTime() - 1).toISOString(),
      },
      {
        userId: user.id,
        courseId: course.id,
        amountPaid: 1001,
        createdAt: cutoff.toISOString(),
      },
      {
        userId: user.id,
        courseId: course.id,
        amountPaid: 1000,
        createdAt: new Date(cutoff.getTime() + 1).toISOString(),
      },
    ]).run();

    const result = getInstructorRevenueOverview(instructor.id, "7d", now);
    expect(result.grossRevenue).toBe(2001);
    expect(result.platformFee).toBe(400);
    expect(result.netEarnings).toBe(1601);
  });

  it("attributes revenue to the course instructor and groups by purchase day", () => {
    const { instructor, course, user, category } = seedBaseData(testDb);
    const anotherInstructor = testDb
      .insert(schema.users)
      .values({ name: "Other Instructor", email: "other@example.com", role: schema.UserRole.Instructor })
      .returning().get();
    const anotherCourse = testDb
      .insert(schema.courses)
      .values({
        title: "Other Course",
        slug: "other-course",
        description: "Other",
        salesCopy: "Other course sales copy.",
        instructorId: anotherInstructor.id,
        categoryId: category.id,
        status: schema.CourseStatus.Published,
      })
      .returning().get();
    testDb.insert(schema.purchases).values([
      { userId: user.id, courseId: course.id, amountPaid: 1000, createdAt: "2026-11-20T10:00:00.000Z" },
      { userId: user.id, courseId: course.id, amountPaid: 2500, createdAt: "2026-11-20T11:00:00.000Z" },
      { userId: user.id, courseId: anotherCourse.id, amountPaid: 9900, createdAt: "2026-11-20T12:00:00.000Z" },
    ]).run();

    const result = getInstructorRevenueOverview(instructor.id, "all");
    expect(result.grossRevenue).toBe(3500);
    expect(result.platformFee).toBe(700);
    expect(result.netEarnings).toBe(2800);
    expect(result.revenueByDay).toEqual([{ date: "2026-11-20", gross: 3500 }]);
  });

  it("returns an empty overview when the instructor has no published courses", () => {
    const { instructor } = seedBaseData(testDb);
    const emptyInstructor = testDb
      .insert(schema.users)
      .values({ name: "New Instructor", email: "new@example.com", role: schema.UserRole.Instructor })
      .returning().get();
    expect(getInstructorRevenueOverview(emptyInstructor.id, "30d")).toMatchObject({
      publishedCourseCount: 0,
      grossRevenue: 0,
      platformFee: 0,
      netEarnings: 0,
      revenueByDay: [],
    });
    expect(instructor.id).not.toBe(emptyInstructor.id);
  });
});
