"use client";

// Nested routes share the root boundary's UI instead of shipping a second
// full error implementation in every route's first-load JavaScript.
export { default } from "@/app/error";
