import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProfilePhotoPicker } from "@/components/app/ProfilePhotoPicker";
const prepare = vi.hoisted(() => vi.fn());
vi.mock("@/lib/profile-photo", () => ({ prepareProfilePhoto: prepare }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("prepara a foto selecionada e permite removê-la", async () => {
  const change = vi.fn();
  const photo = "data:image/jpeg;base64,AAAA";
  prepare.mockResolvedValue(photo);
  const view = render(<ProfilePhotoPicker onChange={change} />);
  fireEvent.change(screen.getByLabelText("Foto de perfil (opcional)"), {
    target: { files: [new File(["photo"], "photo.png", { type: "image/png" })] },
  });
  await waitFor(() => expect(change).toHaveBeenCalledWith(photo));
  view.rerender(<ProfilePhotoPicker value={photo} onChange={change} />);
  expect(screen.getByAltText("Prévia da foto de perfil")).toHaveAttribute("src", photo);
  fireEvent.click(screen.getByRole("button", { name: "Remover foto" }));
  expect(change).toHaveBeenLastCalledWith(null);
});
it("mostra falha sem substituir a foto", async () => {
  prepare.mockRejectedValue(new Error("Escolha uma foto de até 5 MB."));
  const change = vi.fn();
  render(<ProfilePhotoPicker onChange={change} />);
  fireEvent.change(screen.getByLabelText("Foto de perfil (opcional)"), {
    target: { files: [new File(["x"], "photo.png", { type: "image/png" })] },
  });
  expect(await screen.findByRole("alert")).toHaveTextContent("até 5 MB");
  expect(change).not.toHaveBeenCalled();
});
