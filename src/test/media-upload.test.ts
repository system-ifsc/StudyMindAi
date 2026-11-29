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
it("envia 9 MB em partes de 8 MB e 1 MB, sem expor credenciais ao provedor", async () => {
  vi.stubGlobal("sessionStorage", { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() });
  const uploadUrl =
    "https://generativelanguage.googleapis.com/upload/v1beta/files?upload_id=scoped";
  let received = 0;
  const chunks: number[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      if (url === uploadUrl) {
        expect(init.headers).not.toHaveProperty("Authorization");
        expect(init.headers).not.toHaveProperty("x-goog-api-key");
        expect(init.headers).toHaveProperty("X-Goog-Upload-Offset", String(received));
        const size = (init.body as Blob).size;
        chunks.push(size);
        received += size;
        return new Response("");
      }
      const action = JSON.parse(init.body as string).action;
      return Response.json({
        id: "gvideo.owner-session",
        total: 9 * 1024 * 1024,
        received,
        status: received === 9 * 1024 * 1024 ? "done" : "uploading",
        stage: "",
        ...(received === 9 * 1024 * 1024
          ? { transcript: "Fala da aula", material_id: "material" }
          : { uploadUrl, chunkSize: 8 * 1024 * 1024 }),
        ...(action === "video_upload_start" ? { received: 0 } : {}),
      });
    }),
  );
  const result = await uploadLesson(
    new File([new Uint8Array(9 * 1024 * 1024)], "aula.mp4"),
    new AbortController().signal,
    vi.fn(),
  );
  expect(chunks).toEqual([8 * 1024 * 1024, 1024 * 1024]);
  expect(result).toEqual({ transcript: "Fala da aula", materialId: "material" });
});
