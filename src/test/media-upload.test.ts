// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
vi.mock("@/lib/auth/client", () => ({
  auth: {
    getSession: async () => ({
      data: { session: { access_token: "private-bearer", user: { id: "student" } } },
    }),
  },
}));
import { uploadLesson } from "@/lib/media-upload";
afterEach(() => vi.unstubAllGlobals());
it("envia 9 MB apenas ao servidor do StudyMind em partes menores que o limite da hospedagem", async () => {
  vi.stubGlobal("sessionStorage", { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() });
  let received = 0;
  const chunks: number[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      expect(url).toMatch(/^\/api\/assistant/);
      expect(init.headers).toHaveProperty("Authorization", "Bearer private-bearer");
      if (init.body instanceof FormData) {
        expect(init.body.get("offset")).toBe(String(received));
        const size = (init.body.get("chunk") as File).size;
        chunks.push(size);
        received += size;
      }
      return Response.json({
        id: "gvideo.owner-session",
        total: 9 * 1024 * 1024,
        received,
        status: received === 9 * 1024 * 1024 ? "done" : "uploading",
        stage: "",
        ...(received === 9 * 1024 * 1024
          ? { transcript: "Fala da aula", material_id: "material" }
          : {}),
      });
    }),
  );
  const result = await uploadLesson(
    new File([new Uint8Array(9 * 1024 * 1024)], "aula.mp4"),
    new AbortController().signal,
    vi.fn(),
  );
  expect(chunks).toEqual([2097152, 2097152, 2097152, 2097152, 1048576]);
  expect(result).toEqual({ transcript: "Fala da aula", materialId: "material" });
});
