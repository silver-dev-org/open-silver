import { GithubRepo } from "@/takehome-checker/types";
import { pickTakeHome } from "@/takehome-checker/utils";
import { describe, expect, it } from "vitest";

let nextId = 0;

function repo(name: string, fields: Partial<GithubRepo> = {}): GithubRepo {
  nextId += 1;
  return {
    id: nextId,
    name,
    full_name: `owner/${name}`,
    description: null,
    private: false,
    pushed_at: "2026-01-01T00:00:00Z",
    ...fields,
  };
}

const recent = { pushed_at: "2026-06-01T00:00:00Z" };

describe("pickTakeHome", () => {
  it("picks nothing without repos", () => {
    expect(pickTakeHome([])).toBeUndefined();
  });

  it("picks the only repo", () => {
    expect(pickTakeHome([repo("blog")])?.name).toBe("blog");
  });

  it("prefers a name match over a more recent non-match", () => {
    const repos = [repo("blog", recent), repo("acme-take-home")];

    expect(pickTakeHome(repos)?.name).toBe("acme-take-home");
  });

  it("prefers a name match over a description match", () => {
    const repos = [
      repo("api", { description: "Coding challenge", ...recent }),
      repo("acme-challenge"),
    ];

    expect(pickTakeHome(repos)?.name).toBe("acme-challenge");
  });

  it("uses the description when no name matches", () => {
    const repos = [
      repo("blog", recent),
      repo("api", { description: "Solution (take-home)." }),
    ];

    expect(pickTakeHome(repos)?.name).toBe("api");
  });

  it("takes the most recently pushed of several matches", () => {
    const repos = [repo("old-challenge"), repo("new-challenge", recent)];

    expect(pickTakeHome(repos)?.name).toBe("new-challenge");
  });

  it("takes the most recently pushed when nothing matches", () => {
    const repos = [repo("alpha"), repo("zeta", recent)];

    expect(pickTakeHome(repos)?.name).toBe("zeta");
  });

  it.each(["latest", "contest-app", "challenger", "hometake"])(
    "matches whole words only: %s",
    (name) => {
      const repos = [repo(name), repo("blog", recent)];

      expect(pickTakeHome(repos)?.name).toBe("blog");
    },
  );

  it.each([
    "TakeHome",
    "take_home",
    "take.home",
    "Take Home",
    "coding-test",
    "technical_test",
    "tech.test",
    "code-test",
    "assessment",
    "assignment",
    "interview",
    "exercise",
    "prueba-técnica",
    "prueba_tecnica",
    "Desafío",
    "desafio",
    "ejercicio",
    "prueba-te\u0301cnica",
  ])("recognizes %s", (name) => {
    const repos = [repo("blog", recent), repo(name)];

    expect(pickTakeHome(repos)?.name).toBe(name);
  });

  it("treats a missing or null push date as the oldest", () => {
    const repos = [
      repo("alpha", { pushed_at: null }),
      repo("beta", { pushed_at: undefined }),
      repo("gamma"),
    ];

    expect(pickTakeHome(repos)?.name).toBe("gamma");
  });

  it("gives the same result for a reversed input and does not mutate it", () => {
    const repos = [repo("beta"), repo("alpha"), repo("gamma")];
    const original = [...repos];

    expect(pickTakeHome(repos)?.name).toBe("alpha");
    expect(pickTakeHome([...repos].reverse())?.name).toBe("alpha");
    expect(repos).toEqual(original);
  });
});
