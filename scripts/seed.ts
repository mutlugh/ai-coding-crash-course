import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as schema from "../app/db/schema";
import {
  CourseStatus,
  LessonProgressStatus,
  QuestionType,
  TeamMemberRole,
  UserRole,
} from "../app/db/schema";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const migrationsFolder = path.resolve(scriptDirectory, "../drizzle");
const databasePath = process.env.SEED_DB_PATH ?? "data.db";
const sqlite = new Database(databasePath);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");
const db = drizzle(sqlite, { schema });

const now = Date.now();
function daysAgo(days: number): string {
  return new Date(now - days * 24 * 60 * 60 * 1000).toISOString();
}

function count(table: string): number {
  return (sqlite.prepare(`SELECT count(*) AS count FROM ${table}`).get() as { count: number }).count;
}

function clearDatabase() {
  sqlite.exec(`
    DROP TABLE IF EXISTS comments;
    DROP TABLE IF EXISTS course_ratings;
    DROP TABLE IF EXISTS video_watch_events;
    DROP TABLE IF EXISTS quiz_answers;
    DROP TABLE IF EXISTS quiz_attempts;
    DROP TABLE IF EXISTS quiz_options;
    DROP TABLE IF EXISTS quiz_questions;
    DROP TABLE IF EXISTS quizzes;
    DROP TABLE IF EXISTS lesson_progress;
    DROP TABLE IF EXISTS coupons;
    DROP TABLE IF EXISTS team_members;
    DROP TABLE IF EXISTS teams;
    DROP TABLE IF EXISTS purchases;
    DROP TABLE IF EXISTS enrollments;
    DROP TABLE IF EXISTS lessons;
    DROP TABLE IF EXISTS modules;
    DROP TABLE IF EXISTS courses;
    DROP TABLE IF EXISTS categories;
    DROP TABLE IF EXISTS users;
    DROP TABLE IF EXISTS __drizzle_migrations;
  `);
  migrate(db, { migrationsFolder });
}

const courseDefinitions = [
  {
    title: "TypeScript for Production",
    slug: "typescript-for-production",
    instructor: 0,
    category: "Programming",
    price: 7900,
    status: CourseStatus.Published,
    lessons: ["Types That Scale", "Narrowing and Guards", "Generics in Practice", "Typed API Boundaries", "Refactoring Safely", "Testing Types"],
  },
  {
    title: "Practical API Design",
    slug: "practical-api-design",
    instructor: 1,
    category: "Programming",
    price: 8900,
    status: CourseStatus.Published,
    lessons: ["Resource Modeling", "HTTP Semantics", "Validation", "Pagination", "Authentication", "API Testing"],
  },
  {
    title: "Data Stories with SQL",
    slug: "data-stories-with-sql",
    instructor: 2,
    category: "Data Science",
    price: 6900,
    status: CourseStatus.Published,
    lessons: ["Querying a Dataset", "Joins That Explain", "Window Functions", "Building Reports", "Query Performance", "Reliable Metrics"],
  },
  {
    title: "Design Systems in Practice",
    slug: "design-systems-in-practice",
    instructor: 0,
    category: "Design",
    price: 7400,
    status: CourseStatus.Published,
    lessons: ["Tokens and Foundations", "Accessible Components", "Patterns and Variants", "Documentation", "Governance", "Shipping Changes"],
  },
  {
    title: "Kubernetes from Zero",
    slug: "kubernetes-from-zero",
    instructor: 1,
    category: "DevOps",
    price: 9900,
    status: CourseStatus.Draft,
    lessons: ["Containers Refresher", "Your First Cluster", "Deployments", "Observability"],
  },
] as const;

const countries = ["US", "GB", "CA", "DE", "TR", "IN", "BR", "NG"];
const countryDiscount: Record<string, number> = {
  US: 1,
  GB: 1,
  CA: 1,
  DE: 1,
  TR: 0.7,
  IN: 0.5,
  BR: 0.7,
  NG: 0.3,
};

function seeded<T>(items: readonly T[], index: number): T {
  return items[index % items.length];
}

async function seed() {
  console.log(`Recreating analytics seed in ${databasePath}...`);
  clearDatabase();

  const categories = db
    .insert(schema.categories)
    .values([
      { name: "Programming", slug: "programming" },
      { name: "Data Science", slug: "data-science" },
      { name: "Design", slug: "design" },
      { name: "DevOps", slug: "devops" },
    ])
    .returning()
    .all();
  const categoryByName = new Map(categories.map((category) => [category.name, category]));

  const instructorNames = ["Maya Patel", "Noah Williams", "Sofia Garcia", "Theo Brooks"];
  const instructors = instructorNames.map((name, index) =>
    db
      .insert(schema.users)
      .values({
        name,
        email: `instructor${index + 1}@analytics.dev`,
        role: UserRole.Instructor,
        avatarUrl: `https://api.dicebear.com/9.x/avataaars/svg?seed=instructor${index + 1}`,
        createdAt: daysAgo(430 - index * 17),
      })
      .returning()
      .get()
  );
  db.insert(schema.users)
    .values({
      name: "Analytics Admin",
      email: "admin@analytics.dev",
      role: UserRole.Admin,
      createdAt: daysAgo(500),
    })
    .run();

  const students = Array.from({ length: 40 }, (_, index) =>
    db
      .insert(schema.users)
      .values({
        name: `Student ${String(index + 1).padStart(2, "0")}`,
        email: `student${String(index + 1).padStart(2, "0")}@analytics.dev`,
        role: UserRole.Student,
        avatarUrl: `https://api.dicebear.com/9.x/avataaars/svg?seed=student${index + 1}`,
        createdAt: daysAgo(390 - (index % 39) * 10),
      })
      .returning()
      .get()
  );
  const studentByEmail = new Map(students.map((student) => [student.email, student]));

  const courses = courseDefinitions.map((definition, courseIndex) => {
    const course = db
      .insert(schema.courses)
      .values({
        title: definition.title,
        slug: definition.slug,
        description: `${definition.title}: a practical, project-based course with real-world exercises and clear milestones.`,
        salesCopy: `## ${definition.title}\n\nBuild practical skills with focused lessons, examples, and exercises.`,
        instructorId: instructors[definition.instructor].id,
        categoryId: categoryByName.get(definition.category)!.id,
        status: definition.status,
        price: definition.price,
        pppEnabled: true,
        createdAt: daysAgo(410 - courseIndex * 29),
        updatedAt: daysAgo(12 + courseIndex),
      })
      .returning()
      .get();

    const lessonIds: number[] = [];
    const firstModule = db
      .insert(schema.modules)
      .values({ courseId: course.id, title: "Core Concepts", position: 1, createdAt: daysAgo(400 - courseIndex * 25) })
      .returning()
      .get();
    const secondModule = db
      .insert(schema.modules)
      .values({ courseId: course.id, title: "Putting It to Work", position: 2, createdAt: daysAgo(390 - courseIndex * 25) })
      .returning()
      .get();
    definition.lessons.forEach((title, lessonIndex) => {
      const module = lessonIndex < Math.ceil(definition.lessons.length / 2) ? firstModule : secondModule;
      const lesson = db
        .insert(schema.lessons)
        .values({
          moduleId: module.id,
          title,
          content: `## ${title}\n\nA practical lesson with a short exercise and an example to apply the concept.`,
          videoUrl: "https://www.youtube.com/watch?v=zQnBQ4tB3ZA",
          position: lessonIndex + 1,
          durationMinutes: 8 + ((lessonIndex + courseIndex) % 7) * 3,
          createdAt: daysAgo(380 - courseIndex * 20 - lessonIndex),
        })
        .returning()
        .get();
      lessonIds.push(lesson.id);
    });
    return { ...course, lessonIds };
  });

  // A student-course mapping builds 57 individual purchases across the three
  // selling courses. Design Systems stays published with no sales; the fifth
  // course is a draft. The remaining three purchases are team-seat orders.
  const individualPairs: Array<{ studentIndex: number; courseIndex: number; age: number }> = [];
  for (let i = 0; i < 40; i++) {
    individualPairs.push({ studentIndex: i, courseIndex: i % 3, age: 365 - ((i * 37) % 350) });
  }
  for (let i = 0; i < 17; i++) {
    individualPairs.push({ studentIndex: (i * 7 + 3) % 40, courseIndex: (i * 3 + 1) % 3, age: 345 - ((i * 53) % 330) });
  }
  // Guarantee recent activity regardless of the rotation above.
  individualPairs[0] = { studentIndex: 0, courseIndex: 0, age: 2 };
  individualPairs[1] = { studentIndex: 1, courseIndex: 1, age: 5 };

  const purchaseRows: Array<{ id: number; studentIndex: number; courseIndex: number; age: number; country: string }> = [];
  individualPairs.forEach((pair, index) => {
    const country = seeded(countries, index * 5 + pair.studentIndex);
    const course = courses[pair.courseIndex];
    const purchase = db
      .insert(schema.purchases)
      .values({
        userId: students[pair.studentIndex].id,
        courseId: course.id,
        amountPaid: Math.round(course.price * countryDiscount[country]),
        country,
        createdAt: daysAgo(pair.age),
      })
      .returning()
      .get();
    purchaseRows.push({ ...pair, id: purchase.id, country });
  });

  const teamPurchases: Array<{ courseIndex: number; age: number }> = [];
  const teamSpecs = [
    { buyer: 4, courseIndex: 1, redeemerEmails: ["student06@analytics.dev", "student07@analytics.dev", "student08@analytics.dev", "student09@analytics.dev", "student10@analytics.dev"], age: 220, country: "US" },
    { buyer: 14, courseIndex: 2, redeemerEmails: ["student16@analytics.dev", "student17@analytics.dev", "student18@analytics.dev", "student19@analytics.dev"], age: 80, country: "IN" },
    { buyer: 24, courseIndex: 0, redeemerEmails: ["student26@analytics.dev", "student27@analytics.dev", "student28@analytics.dev", "student29@analytics.dev", "student30@analytics.dev", "student31@analytics.dev"], age: 4, country: "GB" },
  ];
  teamSpecs.forEach((spec, teamIndex) => {
    const team = db.insert(schema.teams).values({ createdAt: daysAgo(spec.age) }).returning().get();
    db.insert(schema.teamMembers)
      .values({ teamId: team.id, userId: students[spec.buyer].id, role: TeamMemberRole.Admin, createdAt: daysAgo(spec.age) })
      .run();
    const course = courses[spec.courseIndex];
    const purchase = db
      .insert(schema.purchases)
      .values({
        userId: students[spec.buyer].id,
        courseId: course.id,
        amountPaid: Math.round(course.price * countryDiscount[spec.country]) * (spec.redeemerEmails.length + 1),
        country: spec.country,
        createdAt: daysAgo(spec.age),
      })
      .returning()
      .get();
    const coupons = db
      .insert(schema.coupons)
      .values(Array.from({ length: spec.redeemerEmails.length + 1 }, (_, seatIndex) => ({
        teamId: team.id,
        courseId: course.id,
        code: `ANALYTICS-TEAM-${teamIndex + 1}-SEAT-${seatIndex + 1}`,
        purchaseId: purchase.id,
        createdAt: daysAgo(spec.age),
      })))
      .returning()
      .all();

    spec.redeemerEmails.forEach((email, seatIndex) => {
      const redeemer = studentByEmail.get(email);
      if (!redeemer) throw new Error(`Missing configured coupon redeemer ${email}`);
      db.update(schema.coupons)
        .set({ redeemedByUserId: redeemer.id, redeemedAt: daysAgo(Math.max(1, spec.age - 2 - seatIndex)) })
        .where(eq(schema.coupons.id, coupons[seatIndex].id))
        .run();
    });
    teamPurchases.push({ courseIndex: spec.courseIndex, age: spec.age });
  });

  const enrollments: Array<{ studentIndex: number; courseIndex: number; age: number }> = purchaseRows.map((purchase) => ({
    studentIndex: purchase.studentIndex,
    courseIndex: purchase.courseIndex,
    age: purchase.age,
  }));
  teamPurchases.forEach((purchase, teamIndex) => {
    // Team access follows the configured stable email identities, never array positions.
    const redeemerEmails = teamSpecs[teamIndex].redeemerEmails;
    redeemerEmails.forEach((email) => {
      const studentIndex = students.findIndex((student) => student.email === email);
      if (studentIndex < 0) throw new Error(`Missing configured coupon redeemer ${email}`);
      enrollments.push({ studentIndex, courseIndex: purchase.courseIndex, age: purchase.age });
    });
  });
  const enrollmentKeys = new Set<string>();
  const distinctEnrollments = enrollments.filter(({ studentIndex, courseIndex }) => {
    const key = `${studentIndex}:${courseIndex}`;
    if (enrollmentKeys.has(key)) return false;
    enrollmentKeys.add(key);
    return true;
  });
  distinctEnrollments.forEach(({ studentIndex, courseIndex, age }) => {
    db.insert(schema.enrollments)
      .values({
        userId: students[studentIndex].id,
        courseId: courses[courseIndex].id,
        enrolledAt: daysAgo(age),
        completedAt: studentIndex % 11 === 0 ? daysAgo(Math.max(1, age - 30)) : null,
      })
      .run();
  });

  const quizOptionsByCourse: Array<Array<{ questionId: number; optionId: number; correct: boolean }>> = [];
  courses.slice(0, 4).forEach((course, courseIndex) => {
    const quiz = db
      .insert(schema.quizzes)
      .values({ lessonId: course.lessonIds[1], title: `${course.title} Checkpoint`, passingScore: 0.7 })
      .returning()
      .get();
    const optionRows: Array<{ questionId: number; optionId: number; correct: boolean }> = [];
    ["Which choice best applies the core idea?", "Which check helps keep this solution reliable?", "What is a useful next step?"]
      .forEach((questionText, questionIndex) => {
        const question = db
          .insert(schema.quizQuestions)
          .values({ quizId: quiz.id, questionText, questionType: QuestionType.MultipleChoice, position: questionIndex + 1 })
          .returning()
          .get();
        db.insert(schema.quizOptions)
          .values([
            { questionId: question.id, optionText: "Apply the documented pattern", isCorrect: true },
            { questionId: question.id, optionText: "Skip validation and hope", isCorrect: false },
          ])
          .returning()
          .all()
          .forEach((option) => optionRows.push({ questionId: question.id, optionId: option.id, correct: option.isCorrect }));
      });
    quizOptionsByCourse[courseIndex] = optionRows;
  });

  const progressRows: Array<{ userId: number; lessonId: number; status: LessonProgressStatus; completedAt: string | null }> = [];
  const watchRows: Array<{ userId: number; lessonId: number; eventType: string; positionSeconds: number; createdAt: string }> = [];
  const quizIds = db.select().from(schema.quizzes).all();
  distinctEnrollments.forEach(({ studentIndex, courseIndex, age }, enrollmentIndex) => {
    const course = courses[courseIndex];
    const lessonCount = course.lessonIds.length;
    // Several consistent cliffs: early (lesson 2), middle (lesson 3), and late.
    const completionRatio = [0.18, 0.35, 0.62, 0.82, 1][enrollmentIndex % 5];
    const completedCount = Math.max(1, Math.floor(lessonCount * completionRatio));
    for (let lessonIndex = 0; lessonIndex < completedCount; lessonIndex++) {
      progressRows.push({
        userId: students[studentIndex].id,
        lessonId: course.lessonIds[lessonIndex],
        status: LessonProgressStatus.Completed,
        completedAt: daysAgo(Math.max(1, age - lessonIndex - 1)),
      });
    }
    if (completedCount < lessonCount && enrollmentIndex % 3 !== 0) {
      progressRows.push({
        userId: students[studentIndex].id,
        lessonId: course.lessonIds[completedCount],
        status: LessonProgressStatus.InProgress,
        completedAt: null,
      });
    }

    const quizIndex = courseIndex < 4 ? courseIndex : 0;
    if (studentIndex % 3 !== 0 && quizOptionsByCourse[quizIndex]) {
      const options = quizOptionsByCourse[quizIndex];
      const selectedCorrectCount = studentIndex % 2 === 0 ? 3 : 1;
      const [attempt] = [{ score: selectedCorrectCount / 3, passed: selectedCorrectCount / 3 >= 0.7 }];
      const insertedAttempt = db
        .insert(schema.quizAttempts)
        .values({ userId: students[studentIndex].id, quizId: quizIds[quizIndex].id, ...attempt, attemptedAt: daysAgo(Math.max(1, age - 4)) })
        .returning()
        .get();
      const optionByQuestion = new Map<number, typeof options>();
      options.forEach((option) => optionByQuestion.set(option.questionId, [...(optionByQuestion.get(option.questionId) ?? []), option]));
      optionByQuestion.forEach((questionOptions, questionIndex) => {
        const isCorrect = questionIndex < selectedCorrectCount;
        const selected = questionOptions.find((option) => option.correct === isCorrect)!;
        db.insert(schema.quizAnswers)
          .values({ attemptId: insertedAttempt.id, questionId: selected.questionId, selectedOptionId: selected.optionId })
          .run();
      });
    }

    if (studentIndex % 2 === 0) {
      const lessonId = course.lessonIds[0];
      const eventAge = studentIndex < 3 ? 1 + studentIndex : Math.max(1, age - 3);
      ["play", "progress", "pause"].forEach((eventType, eventIndex) => {
        watchRows.push({
          userId: students[studentIndex].id,
          lessonId,
          eventType,
          positionSeconds: eventIndex * 95,
          createdAt: daysAgo(eventAge),
        });
      });
    }
  });

  if (progressRows.length) db.insert(schema.lessonProgress).values(progressRows).run();
  if (watchRows.length) db.insert(schema.videoWatchEvents).values(watchRows).run();

  const summaries = {
    users: count("users"),
    instructors: (sqlite.prepare("SELECT count(*) AS count FROM users WHERE role = ?").get(UserRole.Instructor) as { count: number }).count,
    students: (sqlite.prepare("SELECT count(*) AS count FROM users WHERE role = ?").get(UserRole.Student) as { count: number }).count,
    courses: count("courses"),
    purchases: count("purchases"),
    enrollments: count("enrollments"),
    lessonProgress: count("lesson_progress"),
    quizzes: count("quizzes"),
    quizAttempts: count("quiz_attempts"),
    videoWatchEvents: count("video_watch_events"),
    coupons: count("coupons"),
    redeemedCoupons: (sqlite.prepare("SELECT count(*) AS count FROM coupons WHERE redeemed_by_user_id IS NOT NULL").get() as { count: number }).count,
  };
  const courseSales = sqlite
    .prepare(`
      SELECT courses.slug AS slug, courses.status AS status, count(purchases.id) AS purchases
      FROM courses LEFT JOIN purchases ON purchases.course_id = courses.id
      GROUP BY courses.id ORDER BY courses.slug
    `)
    .all() as Array<{ slug: string; status: CourseStatus; purchases: number }>;
  const noSalesCourse = courseSales.find((course) => course.slug === "design-systems-in-practice");
  if (!noSalesCourse || noSalesCourse.status !== CourseStatus.Published || noSalesCourse.purchases !== 0) {
    throw new Error(`The published no-sales course was not seeded correctly: ${JSON.stringify(noSalesCourse)}`);
  }

  if (summaries.instructors !== 4 || summaries.students !== 40 || summaries.courses !== 5 || summaries.purchases !== 60) {
    throw new Error(`Unexpected seed totals: ${JSON.stringify(summaries)}`);
  }
  console.log("\nSeed complete. Counts below were read back from inserted records:");
  Object.entries(summaries).forEach(([name, value]) => console.log(`  ${name}: ${value}`));
  console.log("  published courses: 4 (1 with no sales); draft courses: 1; instructor without courses: instructor4@analytics.dev");
  console.log(`  course sales: ${courseSales.map(({ slug, purchases }) => `${slug}=${purchases}`).join(", ")}`);
  sqlite.close();
}

seed().catch((error: unknown) => {
  console.error(error);
  sqlite.close();
  process.exitCode = 1;
});
