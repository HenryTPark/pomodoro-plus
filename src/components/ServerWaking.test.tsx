import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ServerWaking from "@/components/ServerWaking";

describe("ServerWaking", () => {
  it("announces that the server is waking", () => {
    render(<ServerWaking />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Waking up the server…",
    );
  });
});
