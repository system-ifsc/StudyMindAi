import { z } from "zod";

export const avatarSchema = z
  .string()
  .max(90000)
  .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/)
  .nullable();
export function avatarFileError(file: { size: number; type: string }): string | null {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    return "Escolha uma imagem JPG, PNG ou WebP.";
  if (file.size > 5 * 1024 * 1024) return "Escolha uma foto de até 5 MB.";
  return null;
}
