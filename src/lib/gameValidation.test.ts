import { describe, it, expect } from "vitest";
import { validateGameForm } from "./gameValidation";
import { TEXT_LIMITS } from "./constants";

describe("validateGameForm", () => {
  it("returns valid for valid form data", () => {
    const result = validateGameForm({
      name: "Friday Game Night",
      playDays: [5],
    });

    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("fails for empty name", () => {
    const result = validateGameForm({
      name: "",
      playDays: [5],
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain("Please enter a game name");
  });

  it("fails for whitespace-only name", () => {
    const result = validateGameForm({
      name: "   ",
      playDays: [5],
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain("Please enter a game name");
  });

  it("fails for no play days selected", () => {
    const result = validateGameForm({
      name: "Game Night",
      playDays: [],
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain("Please select at least one play day");
  });

  it("passes with a single play day selected", () => {
    const result = validateGameForm({
      name: "Game Night",
      playDays: [3], // Wednesday
    });

    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("passes with all play days selected", () => {
    const result = validateGameForm({
      name: "Daily Games",
      playDays: [0, 1, 2, 3, 4, 5, 6],
    });

    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("returns multiple errors when both name and play days are invalid", () => {
    const result = validateGameForm({
      name: "",
      playDays: [],
    });

    expect(result.valid).toBe(false);
    expect(result.errors.length).toBe(2);
    expect(result.errors).toContain("Please enter a game name");
    expect(result.errors).toContain("Please select at least one play day");
  });

  it("accepts names with special characters", () => {
    const result = validateGameForm({
      name: "D&D: Campaign #2!",
      playDays: [5],
    });

    expect(result.valid).toBe(true);
  });

  it("accepts names with leading/trailing whitespace (trims internally)", () => {
    const result = validateGameForm({
      name: "  Game Night  ",
      playDays: [5],
    });

    expect(result.valid).toBe(true);
  });

  it("handles undefined playDays gracefully", () => {
    const result = validateGameForm({
      name: "Game Night",
      playDays: undefined as unknown as number[],
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain("Please select at least one play day");
  });

  it("fails for game name exceeding max length", () => {
    const longName = "A".repeat(TEXT_LIMITS.GAME_NAME + 1);
    const result = validateGameForm({
      name: longName,
      playDays: [5],
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(`Game name must be ${TEXT_LIMITS.GAME_NAME} characters or less`);
  });

  it("passes for game name at exactly max length", () => {
    const exactLengthName = "A".repeat(TEXT_LIMITS.GAME_NAME);
    const result = validateGameForm({
      name: exactLengthName,
      playDays: [5],
    });

    expect(result.valid).toBe(true);
  });

  it("fails for description exceeding max length", () => {
    const longDescription = "A".repeat(TEXT_LIMITS.GAME_DESCRIPTION + 1);
    const result = validateGameForm({
      name: "Game Night",
      description: longDescription,
      playDays: [5],
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(`Description must be ${TEXT_LIMITS.GAME_DESCRIPTION} characters or less`);
  });

  it("passes for description at exactly max length", () => {
    const exactLengthDescription = "A".repeat(TEXT_LIMITS.GAME_DESCRIPTION);
    const result = validateGameForm({
      name: "Game Night",
      description: exactLengthDescription,
      playDays: [5],
    });

    expect(result.valid).toBe(true);
  });

  it("passes for undefined description", () => {
    const result = validateGameForm({
      name: "Game Night",
      playDays: [5],
    });

    expect(result.valid).toBe(true);
  });

  it("passes for empty description", () => {
    const result = validateGameForm({
      name: "Game Night",
      description: "",
      playDays: [5],
    });

    expect(result.valid).toBe(true);
  });

  it("passes with no play days when adHocOnly is true", () => {
    const result = validateGameForm({
      name: "Ad Hoc Game",
      playDays: [],
      adHocOnly: true,
    });
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("still fails with no play days when adHocOnly is false", () => {
    const result = validateGameForm({
      name: "Regular Game",
      playDays: [],
      adHocOnly: false,
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toContain("Please select at least one play day");
  });

  it("still fails with no play days when adHocOnly is undefined", () => {
    const result = validateGameForm({
      name: "Regular Game",
      playDays: [],
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toContain("Please select at least one play day");
  });

  describe("campaign date validation", () => {
    const validBase = { name: "Game Night", playDays: [5] as number[] };

    it("passes with no campaign dates", () => {
      const result = validateGameForm(validBase);
      expect(result.valid).toBe(true);
    });

    it("passes with only start date", () => {
      const result = validateGameForm({
        ...validBase,
        campaignStartDate: "2025-06-01",
      });
      expect(result.valid).toBe(true);
    });

    it("passes with only end date", () => {
      const result = validateGameForm({
        ...validBase,
        campaignEndDate: "2025-06-01",
      });
      expect(result.valid).toBe(true);
    });

    it("passes when end date is after start date", () => {
      const result = validateGameForm({
        ...validBase,
        campaignStartDate: "2025-03-01",
        campaignEndDate: "2025-06-01",
      });
      expect(result.valid).toBe(true);
    });

    it("passes when end date equals start date", () => {
      const result = validateGameForm({
        ...validBase,
        campaignStartDate: "2025-06-01",
        campaignEndDate: "2025-06-01",
      });
      expect(result.valid).toBe(true);
    });

    it("fails when end date is before start date", () => {
      const result = validateGameForm({
        ...validBase,
        campaignStartDate: "2025-06-01",
        campaignEndDate: "2025-03-01",
      });
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        "Campaign end date must be on or after start date"
      );
    });

    it("fails when start toggle is on but no date is provided", () => {
      const result = validateGameForm({
        ...validBase,
        useCustomStart: true,
        campaignStartDate: null,
      });
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        "Please select a campaign start date or disable the toggle"
      );
    });

    it("fails when end toggle is on but no date is provided", () => {
      const result = validateGameForm({
        ...validBase,
        useCustomEnd: true,
        campaignEndDate: null,
      });
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        "Please select a campaign end date or disable the toggle"
      );
    });

    it("passes when start toggle is on and date is provided", () => {
      const result = validateGameForm({
        ...validBase,
        useCustomStart: true,
        campaignStartDate: "2025-06-01",
      });
      expect(result.valid).toBe(true);
    });

    it("passes when toggles are off and no dates are provided", () => {
      const result = validateGameForm({
        ...validBase,
        useCustomStart: false,
        useCustomEnd: false,
        campaignStartDate: null,
        campaignEndDate: null,
      });
      expect(result.valid).toBe(true);
    });

    it("reports both toggle errors at once", () => {
      const result = validateGameForm({
        ...validBase,
        useCustomStart: true,
        useCustomEnd: true,
        campaignStartDate: null,
        campaignEndDate: null,
      });
      expect(result.valid).toBe(false);
      expect(result.errors).toHaveLength(2);
    });
  });

  describe("default session time validation", () => {
    const validBase = {
      name: "Game Night",
      playDays: [5],
      defaultStartTime: "18:00",
      defaultEndTime: "22:00",
    };

    it("passes when both times are filled in", () => {
      expect(validateGameForm(validBase)).toEqual({ valid: true, errors: [] });
    });

    it("fails when the start time is blank", () => {
      const result = validateGameForm({ ...validBase, defaultStartTime: "" });
      expect(result.valid).toBe(false);
      expect(result.errors).toEqual(["Please enter a default start time"]);
    });

    it("fails when the end time is blank", () => {
      const result = validateGameForm({ ...validBase, defaultEndTime: "" });
      expect(result.valid).toBe(false);
      expect(result.errors).toEqual(["Please enter a default end time"]);
    });

    it("reports both blank times at once", () => {
      const result = validateGameForm({
        ...validBase,
        defaultStartTime: "",
        defaultEndTime: "",
      });
      expect(result.valid).toBe(false);
      expect(result.errors).toHaveLength(2);
    });

    it("accepts an end time past midnight", () => {
      const result = validateGameForm({ ...validBase, defaultEndTime: "01:00" });
      expect(result.valid).toBe(true);
    });
  });
});
