import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockGetAuthUser,
  mockGetJob,
  mockGetClusters,
  mockUpsertEvidence,
  mockMarkSelectedClusters,
  mockResume,
  MockHookNotFoundError,
} = vi.hoisted(() => {
  class FakeHookNotFoundError extends Error {
    constructor(message = "Hook not found") {
      super(message);
      this.name = "HookNotFoundError";
    }
  }
  return {
    mockGetAuthUser: vi.fn(),
    mockGetJob: vi.fn(),
    mockGetClusters: vi.fn(),
    mockUpsertEvidence: vi.fn(),
    mockMarkSelectedClusters: vi.fn(),
    mockResume: vi.fn(),
    MockHookNotFoundError: FakeHookNotFoundError,
  };
});

vi.mock("workflow/errors", () => ({
  HookNotFoundError: MockHookNotFoundError,
}));

vi.mock("@/workflows/idea-validator", () => ({
  gate1: { resume: mockResume },
}));

vi.mock("@/lib/idea-validator/auth", () => ({
  getAuthenticatedUser: mockGetAuthUser,
}));

vi.mock("@/lib/idea-validator/store", () => ({
  ideaStore: {
    getJob: mockGetJob,
    getClusters: mockGetClusters,
    upsertEvidence: mockUpsertEvidence,
    markSelectedClusters: mockMarkSelectedClusters,
  },
}));

import { POST } from "@/app/api/idea-validator/jobs/[id]/gate/1/route";
import { NextRequest } from "next/server";

const CLUSTER_UUID = "11111111-1111-4111-8111-111111111111";

function makeReq(body: unknown) {
  return new NextRequest("http://localhost/api/idea-validator/jobs/job-1/gate/1", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer valid-token",
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/idea-validator/jobs/[id]/gate/1", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({ id: "owner-1" });
    mockGetJob.mockResolvedValue({ id: "job-1", user_id: "owner-1", status: "awaiting_input" });
    mockGetClusters.mockResolvedValue([{ id: CLUSTER_UUID, job_id: "job-1" }]);
    mockUpsertEvidence.mockResolvedValue([]);
    mockMarkSelectedClusters.mockResolvedValue(undefined);
    mockResume.mockResolvedValue(undefined);
  });

  it("returns 403 when another user tries to submit Gate 1", async () => {
    mockGetAuthUser.mockResolvedValue({ id: "other-user" });
    const res = await POST(makeReq({ clusterIds: [CLUSTER_UUID] }), {
      params: Promise.resolve({ id: "job-1" }),
    });
    expect(res.status).toBe(403);
    expect(mockResume).not.toHaveBeenCalled();
  });

  it("returns 409 when the job is no longer awaiting_input", async () => {
    mockGetJob.mockResolvedValue({ id: "job-1", user_id: "owner-1", status: "running" });
    const res = await POST(makeReq({ clusterIds: [CLUSTER_UUID] }), {
      params: Promise.resolve({ id: "job-1" }),
    });
    expect(res.status).toBe(409);
    expect(mockResume).not.toHaveBeenCalled();
  });

  it("returns 400 when a selected cluster does not belong to the job", async () => {
    const res = await POST(
      makeReq({ clusterIds: ["22222222-2222-4222-8222-222222222222"] }),
      { params: Promise.resolve({ id: "job-1" }) }
    );
    expect(res.status).toBe(400);
    expect(mockResume).not.toHaveBeenCalled();
  });

  it("returns 409 when gate1.resume throws HookNotFoundError (double submit)", async () => {
    mockResume.mockRejectedValue(new MockHookNotFoundError());
    const res = await POST(makeReq({ clusterIds: [CLUSTER_UUID] }), {
      params: Promise.resolve({ id: "job-1" }),
    });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe("This step is no longer open.");
  });

  it("saves pasted evidence, marks selection, and resumes gate1", async () => {
    const res = await POST(
      makeReq({
        clusterIds: [CLUSTER_UUID],
        userNotes: "Two clinics confirmed they spend 4 hours weekly chasing missed appointments.",
      }),
      { params: Promise.resolve({ id: "job-1" }) }
    );
    expect(res.status).toBe(200);
    expect(mockUpsertEvidence).toHaveBeenCalledTimes(1);
    expect(mockMarkSelectedClusters).toHaveBeenCalledWith("job-1", [CLUSTER_UUID]);
    expect(mockResume).toHaveBeenCalledWith("idea:job-1:gate1", {
      clusterIds: [CLUSTER_UUID],
    });
  });
});
