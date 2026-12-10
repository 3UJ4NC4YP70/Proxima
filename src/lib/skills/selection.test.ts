/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ transaction: vi.fn() }));

vi.mock("@/lib/db", () => ({ db: { $transaction: state.transaction } }));

import { setSkillSelected } from "./selection";

const selectedState = { skillId: "data-analysis", enabled: true, selected: true };

function transactionClient(overrides: { count?: number; selected?: boolean; enabled?: boolean } = {}) {
  return {
    userSkill: {
      findUnique: vi.fn().mockResolvedValue({
        enabled: overrides.enabled ?? true,
        selected: overrides.selected ?? false,
      }),
      count: vi.fn().mockResolvedValue(overrides.count ?? 2),
      update: vi.fn().mockResolvedValue(selectedState),
    },
  };
}

beforeEach(() => {
  state.transaction.mockReset();
});

describe("setSkillSelected", () => {
  it("checks the cap and updates in one serializable transaction", async () => {
    const tx = transactionClient();
    state.transaction.mockImplementation(async (callback) => callback(tx));

    await expect(setSkillSelected("user-1", "data-analysis", true)).resolves.toEqual(selectedState);

    expect(state.transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "Serializable",
      maxWait: 5_000,
      timeout: 10_000,
    });
    expect(tx.userSkill.count).toHaveBeenCalledWith({
      where: { userId: "user-1", enabled: true, selected: true },
    });
    expect(tx.userSkill.update).toHaveBeenCalledWith({
      where: { userId_skillId: { userId: "user-1", skillId: "data-analysis" } },
      data: { selected: true },
      select: { skillId: true, enabled: true, selected: true },
    });
  });

  it("retries a serialization failure against the winner's committed state", async () => {
    const tx = transactionClient({ count: 3 });
    state.transaction
      .mockRejectedValueOnce(Object.assign(new Error("write conflict"), { code: "P2034" }))
      .mockImplementationOnce(async (callback) => callback(tx));

    await expect(setSkillSelected("user-1", "data-analysis", true)).rejects.toThrow(
      "You can select up to 3 skills",
    );
    expect(state.transaction).toHaveBeenCalledTimes(2);
    expect(tx.userSkill.update).not.toHaveBeenCalled();
  });

  it("does not retry ordinary validation failures", async () => {
    const tx = transactionClient({ enabled: false });
    state.transaction.mockImplementation(async (callback) => callback(tx));

    await expect(setSkillSelected("user-1", "data-analysis", true)).rejects.toThrow(
      "Enable this skill",
    );
    expect(state.transaction).toHaveBeenCalledOnce();
  });

  it("stops after a bounded number of serialization retries", async () => {
    state.transaction.mockRejectedValue(Object.assign(new Error("write conflict"), { code: "P2034" }));

    await expect(setSkillSelected("user-1", "data-analysis", true)).rejects.toThrow("write conflict");
    expect(state.transaction).toHaveBeenCalledTimes(4);
  });
});
