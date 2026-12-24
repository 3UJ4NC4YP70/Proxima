/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import { ONBOARDING, composeDisplayName, validateOnboarding } from "./onboarding";

describe("sign-up validation", () => {
  it("accepts a first name, optional surname, adult age and accepted Terms", () => {
    const errors = validateOnboarding({
      firstName: "Sujan",
      lastName: "Shrestha",
      age: "21",
      termsAccepted: true,
    });
    expect(errors).toEqual({});
    expect(composeDisplayName("Sujan", "Shrestha")).toBe("Sujan Shrestha");
    expect(composeDisplayName("Sujan", "")).toBe("Sujan");
  });

  it("requires Terms acceptance and blocks children under 13", () => {
    const errors = validateOnboarding({
      firstName: "Sam",
      lastName: "",
      age: "12",
      termsAccepted: false,
    });
    expect(errors.terms).toBeTruthy();
    expect(errors.age).toContain("at least 13");
  });

  it("rejects non-numeric ages, missing first names and overly long full names", () => {
    const missing = validateOnboarding({
      firstName: " ",
      lastName: "",
      age: "twenty",
      termsAccepted: true,
    });
    expect(missing.firstName).toBeTruthy();
    expect(missing.age).toBeTruthy();

    const tooLong = validateOnboarding({
      firstName: "A",
      lastName: "x".repeat(ONBOARDING.lastNameMax),
      age: "21",
      termsAccepted: true,
    });
    expect(tooLong.lastName).toBeTruthy();
  });
});
