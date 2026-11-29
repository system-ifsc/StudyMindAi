import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { AvailabilityEditor } from "@/components/app/AvailabilityEditor";

afterEach(cleanup);
function Editor() {
  const [value, setValue] = useState([60, 60, 60, 60, 60, 0, 0]);
  return <AvailabilityEditor value={value} onChange={setValue} />;
}
it("permite apagar os minutos e digitar outro valor sem inserir zero", () => {
  render(<Editor />);
  const input = screen.getAllByRole("spinbutton")[0]!;
  fireEvent.change(input, { target: { value: "" } });
  expect(input).toHaveValue(null);
  fireEvent.change(input, { target: { value: "45" } });
  expect(input).toHaveValue(45);
  fireEvent.blur(input);
  expect(input).toHaveValue(45);
});
it("normaliza um campo vazio ao sair e mantém os limites", () => {
  render(<Editor />);
  const input = screen.getAllByRole("spinbutton")[0]!;
  fireEvent.change(input, { target: { value: "" } });
  fireEvent.blur(input);
  expect(input).toHaveValue(0);
  fireEvent.change(input, { target: { value: "1000" } });
  fireEvent.blur(input);
  expect(input).toHaveValue(960);
});
