import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/mongodb", () => ({ default: vi.fn(async () => undefined) }));

let pipeline: any[] = [];
const oid = (s: string) => ({ toString: () => s });
vi.mock("@/models/User", () => ({
  default: {
    aggregate: async (p: any[]) => {
      pipeline = p;
      return [
        {
          _id: oid("507f1f77bcf86cd799439011"),
          fullName: "Alumni One",
          profilePhoto: "data:image/jpeg;base64,/9j/MEMSECRET",
          graduationYear: 2022,
          postId: oid("507f1f77bcf86cd799439012"),
          imageUrl: "https://res.cloudinary.com/x/image/upload/memory.jpg",
          caption: "Graduation day",
          memoryYear: 2022,
          likeCount: 3,
          viewCount: 10,
          featuredScore: 5,
        },
      ];
    },
  },
}));

describe("public alumni memories showcase", () => {
  it("keeps the published memory image but never the personal profile photo", async () => {
    const { listPublicAlumniMemoriesShowcase } = await import("../public-memories");
    const items = await listPublicAlumniMemoriesShowcase(8);
    expect(JSON.stringify(items)).not.toContain("MEMSECRET");
    expect(items).toHaveLength(1);
    expect(items[0].profilePhoto).toBeNull();
    expect(items[0].imageUrl).toBe("https://res.cloudinary.com/x/image/upload/memory.jpg");
    expect(items[0].caption).toBe("Graduation day");
    expect(items[0].fullName).toBe("Alumni One");
  });

  it("does not project profilePhoto from the database at all", async () => {
    const { listPublicAlumniMemoriesShowcase } = await import("../public-memories");
    await listPublicAlumniMemoriesShowcase(8);
    const project = pipeline.find((st) => st.$project)?.$project;
    expect(project).toBeTruthy();
    expect(project.profilePhoto).toBeUndefined();
    expect(project.imageUrl).toBeDefined();
  });
});
