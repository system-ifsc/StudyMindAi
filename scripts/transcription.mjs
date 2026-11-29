import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
const setup = process.argv.includes("--setup");
const directory = resolve(process.env.TRANSCRIPTION_DATA_DIR || "data/transcription");
const model =
  process.env.LOCAL_TRANSCRIPTION_MODEL === "whisper-1"
    ? "base"
    : process.env.LOCAL_TRANSCRIPTION_MODEL || "base";
if (!["tiny", "base", "small"].includes(model))
  throw new Error("O serviço incluído aceita os modelos tiny, base e small.");
const url = new URL(
  process.env.LOCAL_TRANSCRIPTION_URL || "http://127.0.0.1:9000/v1/audio/transcriptions",
);
if (
  url.protocol !== "http:" ||
  url.hostname !== "127.0.0.1" ||
  url.pathname !== "/v1/audio/transcriptions" ||
  url.username ||
  url.password ||
  url.search ||
  url.hash
)
  throw new Error(
    "O serviço incluído usa http://127.0.0.1:9000/v1/audio/transcriptions (porta configurável).",
  );
await mkdir(directory, { recursive: true, mode: 0o700 });
const args = [
  "run",
  "--no-project",
  ...(setup ? [] : ["--offline"]),
  "--python",
  "3.12",
  "--with",
  "faster-whisper==1.2.1",
  "--with",
  "av==16.0.1",
  "python",
  "scripts/transcription/server.py",
  "--directory",
  join(directory, "models"),
  "--model",
  model,
  "--port",
  url.port || "80",
  ...(setup ? ["--download"] : []),
];
const child = spawn("uv", args, {
  stdio: "inherit",
  env: {
    ...process.env,
    UV_CACHE_DIR: join(directory, "uv-cache"),
    UV_PYTHON_INSTALL_DIR: join(directory, "python"),
    HF_HOME: join(directory, "hub"),
    HF_HUB_DISABLE_TELEMETRY: "1",
    HF_HUB_DISABLE_XET: "1",
  },
});
child.on("error", () => {
  console.error("Não foi possível iniciar uv. Instale uv e execute npm run transcription:setup.");
  process.exitCode = 1;
});
for (const event of ["SIGINT", "SIGTERM"]) process.on(event, () => child.kill(event));
child.on("exit", async (code) => {
  if (code !== 0) {
    process.exitCode = code || 1;
    return;
  }
  if (setup && process.argv.includes("--configure")) {
    let text = await readFile(".env", "utf8").catch(() => "");
    for (const [key, value] of [
      ["LOCAL_TRANSCRIPTION_URL", url.href],
      ["LOCAL_TRANSCRIPTION_MODEL", model],
    ]) {
      const pattern = new RegExp(`^${key}=.*$`, "m");
      if (pattern.test(text)) text = text.replace(pattern, `${key}=${value}`);
      else text += `\n${key}=${value}\n`;
    }
    await writeFile(".env", text, { mode: 0o600 });
    console.log(
      "Transcrição local configurada. Inicie npm run transcription:start e reinicie o StudyMind.",
    );
  }
});
