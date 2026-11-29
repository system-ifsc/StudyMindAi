import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CameraCapture } from "@/components/app/CameraCapture";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("captura uma foto da câmera e desliga os tracks ao fechar", async () => {
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] };
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage,
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) =>
    callback(new Blob(["photo"], { type: "image/jpeg" })),
  );
  vi.stubGlobal("URL", { createObjectURL: () => "blob:photo", revokeObjectURL: vi.fn() });
  const onCapture = vi.fn();
  const onClose = vi.fn();
  const view = render(<CameraCapture onCapture={onCapture} onClose={onClose} />);
  await waitFor(() =>
    expect(view.container.ownerDocument.querySelector("video")?.srcObject).toBe(stream),
  );
  const video = document.querySelector("video")!;
  Object.defineProperties(video, { videoWidth: { value: 1280 }, videoHeight: { value: 720 } });
  fireEvent.loadedData(video);
  fireEvent.click(screen.getByRole("button", { name: "Tirar foto" }));
  await screen.findByAltText("Foto capturada para anexar");
  fireEvent.click(screen.getByRole("button", { name: "Usar foto" }));
  expect(onCapture.mock.calls[0]?.[0]).toBeInstanceOf(File);
  expect(onCapture.mock.calls[0]?.[0].type).toBe("image/jpeg");
  expect(onClose).toHaveBeenCalled();
  view.unmount();
  expect(stop).toHaveBeenCalled();
  expect(getUserMedia).toHaveBeenCalledWith(
    expect.objectContaining({
      audio: false,
      video: expect.objectContaining({ facingMode: { ideal: "environment" } }),
    }),
  );
});

it("explica quando a permissão da câmera é negada", async () => {
  vi.stubGlobal("navigator", {
    mediaDevices: {
      getUserMedia: vi.fn().mockRejectedValue(new DOMException("Denied", "NotAllowedError")),
    },
  });
  render(<CameraCapture onCapture={vi.fn()} onClose={vi.fn()} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("bloqueou a câmera ao vivo");
  expect(screen.queryByRole("button", { name: "Tirar foto" })).not.toBeInTheDocument();
  expect(screen.getByLabelText("Tirar foto com a câmera do celular")).toHaveAttribute(
    "capture",
    "environment",
  );
});

it("permite anexar uma foto pela câmera nativa após o bloqueio da câmera ao vivo", async () => {
  vi.stubGlobal("navigator", {
    mediaDevices: {
      getUserMedia: vi.fn().mockRejectedValue(new DOMException("Denied", "NotAllowedError")),
    },
  });
  vi.stubGlobal("URL", { createObjectURL: () => "blob:photo", revokeObjectURL: vi.fn() });
  const onCapture = vi.fn();
  render(<CameraCapture onCapture={onCapture} onClose={vi.fn()} />);
  await screen.findByRole("alert");
  const file = new File(["photo"], "camera.png", { type: "image/png" });
  fireEvent.change(screen.getByLabelText("Tirar foto com a câmera do celular"), {
    target: { files: [file] },
  });
  await screen.findByAltText("Foto capturada para anexar");
  fireEvent.click(screen.getByRole("button", { name: "Usar foto" }));
  expect(onCapture).toHaveBeenCalledWith(file);
});

it("solicita a câmera novamente sem mandar o usuário para configurações", async () => {
  const stop = vi.fn();
  const getUserMedia = vi
    .fn()
    .mockRejectedValueOnce(new DOMException("Denied", "NotAllowedError"))
    .mockResolvedValueOnce({ getTracks: () => [{ stop }] });
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  const view = render(<CameraCapture onCapture={vi.fn()} onClose={vi.fn()} />);
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Tentar câmera ao vivo novamente" }));
  await waitFor(() => expect(document.querySelector("video")?.srcObject).toBeTruthy());
  expect(getUserMedia).toHaveBeenCalledTimes(2);
  view.unmount();
  expect(stop).toHaveBeenCalled();
});
