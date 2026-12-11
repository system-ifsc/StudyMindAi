import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ChatCamera } from "@/components/sections/ChatCamera";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("abre a câmera, captura um JPEG e desliga a câmera", async () => {
  const stop = vi.fn();
  const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] });
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage,
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) =>
    callback(new Blob(["photo"], { type: "image/jpeg" })),
  );
  const onCapture = vi.fn().mockResolvedValue(undefined);
  const onOpenChange = vi.fn();
  const view = render(<ChatCamera open onOpenChange={onOpenChange} onCapture={onCapture} />);
  await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
  expect(getUserMedia).toHaveBeenCalledWith({
    video: { facingMode: { ideal: "environment" } },
    audio: false,
  });
  const video = screen.getByLabelText("Prévia da câmera");
  Object.defineProperties(video, { videoWidth: { value: 640 }, videoHeight: { value: 480 } });
  fireEvent.loadedData(video);
  fireEvent.click(screen.getByRole("button", { name: "Tirar foto" }));
  await waitFor(() => expect(onCapture).toHaveBeenCalledTimes(1));
  const file = onCapture.mock.calls[0]?.[0] as File;
  expect(file.type).toBe("image/jpeg");
  expect(file.name).toMatch(/^foto-.*\.jpg$/);
  expect(drawImage).toHaveBeenCalled();
  expect(stop).toHaveBeenCalled();
  expect(onOpenChange).toHaveBeenCalledWith(false);
  view.unmount();
});

it("explica quando o acesso à câmera é negado", async () => {
  vi.stubGlobal("navigator", {
    mediaDevices: {
      getUserMedia: vi.fn().mockRejectedValue(new DOMException("Denied", "NotAllowedError")),
    },
  });
  render(<ChatCamera open onOpenChange={vi.fn()} onCapture={vi.fn()} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Permita o acesso à câmera");
  expect(screen.getByRole("button", { name: "Tirar foto" })).toBeDisabled();
});
