import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BarChart } from "./BarChart";

describe("BarChart", () => {
  it("renders fractional y-axis ticks without rounding them away", () => {
    render(
      <BarChart
        ariaLabel="Error rate by service"
        data={[
          { label: "checkout", value: 0.04, display: "4%" },
          { label: "payments", value: 0.01, display: "1%" },
        ]}
      />,
    );
    expect(screen.getByText("0.01")).toBeInTheDocument();
    expect(screen.getByText("0.02")).toBeInTheDocument();
    expect(screen.getByText("0.04")).toBeInTheDocument();
  });

  it("renders nothing when there is no data", () => {
    const { container } = render(<BarChart ariaLabel="Empty" data={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
