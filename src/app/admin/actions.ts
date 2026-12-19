"use server";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { signOut } from "@/auth";

/** Sign out of the administrator session and return to the sign-in form. */
export async function adminSignOut() {
  await signOut({ redirectTo: "/admin/login" });
}
