/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { render, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WarpReveal, WARP_SESSION_KEY } from "./warp-reveal";

describe("<WarpReveal />", () => {
  it("renders nothing on a normal visit", async () => {
    window.sessionStorage.removeItem(WARP_SESSION_KEY);
    render(<WarpReveal />);
    expect(document.querySelector("[data-warp-reveal]")).toBeNull();
  });

  it("plays the arrival warp once when flagged, then removes itself", async () => {
    window.sessionStorage.setItem(WARP_SESSION_KEY, "1");
    render(<WarpReveal />);

    await waitFor(() => expect(document.querySelector("[data-warp-reveal]")).not.toBeNull(), {
      timeout: 3000,
    });
    // The flag is consumed so a refresh does not replay the arrival.
    expect(window.sessionStorage.getItem(WARP_SESSION_KEY)).toBeNull();

    // jsdom has no canvas 2d context, so the hard-stop timer ends the reveal.
    await waitFor(() => expect(document.querySelector("[data-warp-reveal]")).toBeNull(), {
      timeout: 4000,
    });
  });
});
