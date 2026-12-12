import { avatarFileError, avatarSchema } from "@/lib/core/avatar";

export async function prepareProfilePhoto(file: File): Promise<string> {
  const error = avatarFileError(file);
  if (error) throw new Error(error);
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Não foi possível preparar a foto.");
    const side = Math.min(bitmap.width, bitmap.height);
    context.fillStyle = "#fff";
    context.fillRect(0, 0, 256, 256);
    context.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      256,
      256,
    );
    return avatarSchema.parse(canvas.toDataURL("image/jpeg", 0.75))!;
  } finally {
    bitmap.close();
  }
}
