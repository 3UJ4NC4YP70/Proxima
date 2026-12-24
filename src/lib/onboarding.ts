/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { LEGAL_UPDATED } from "./legal";
import { LIMITS } from "./limits";

/**
 * Rules shared by the sign-up form and the server so they never disagree.
 * The minimum age matches Privacy → Children ("at least 13") and Google's
 * minimum age for creating an account.
 */
export const ONBOARDING = {
  minAge: 13,
  maxAge: 120,
  firstNameMax: 40,
  lastNameMax: 40,
} as const;

/** Terms version recorded with the acceptance date on the account. */
export const TERMS_VERSION = LEGAL_UPDATED.terms;

export type OnboardingErrors = {
  firstName?: string;
  lastName?: string;
  age?: string;
  terms?: string;
};

/** "First Last" — what PROXIMA calls the person and what Settings edits. */
export function composeDisplayName(firstName: string, lastName: string): string {
  return [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");
}

/**
 * Friendly validation for the sign-up form. The server enforces the same
 * limits in profileUpdateSchema (plus the Terms acceptance requirement).
 */
export function validateOnboarding(input: {
  firstName: string;
  lastName: string;
  age: string;
  termsAccepted: boolean;
}): OnboardingErrors {
  const errors: OnboardingErrors = {};
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  const displayName = composeDisplayName(firstName, lastName);
  const age = Number(input.age);

  if (!firstName) errors.firstName = "Please enter your first name.";
  else if (firstName.length > ONBOARDING.firstNameMax)
    errors.firstName = `First name must be ${ONBOARDING.firstNameMax} characters or fewer.`;

  if (lastName.length > ONBOARDING.lastNameMax)
    errors.lastName = `Last name must be ${ONBOARDING.lastNameMax} characters or fewer.`;
  else if (displayName.length > LIMITS.displayNameMax)
    errors.lastName = "That full name is a little too long.";

  if (!/^\d+$/.test(input.age.trim()) || !Number.isInteger(age) || age > ONBOARDING.maxAge)
    errors.age = `Enter an age from ${ONBOARDING.minAge} to ${ONBOARDING.maxAge}.`;
  else if (age < ONBOARDING.minAge)
    errors.age = `You must be at least ${ONBOARDING.minAge} to create an account.`;

  if (!input.termsAccepted) errors.terms = "Please accept the Terms of Use and Privacy Policy.";
  return errors;
}
