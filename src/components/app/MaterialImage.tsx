import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRepo } from "@/hooks/use-data";
import { detectKind } from "@/lib/core/files";
import { ImageIcon } from "lucide-react";

/** URLs locais temporárias; o arquivo privado sempre é obtido pelo Repo. */
export function MaterialImage({ materialId, name }: { materialId: string; name: string }) {
  const repo = useRepo();
  const [url, setUrl] = useState("");
  const image = useQuery({
    queryKey: [repo.mode, "material-image", materialId],
    queryFn: async () => {
      const files = await repo.list("material_files", {
        field: "material_id",
        values: [materialId],
      });
      const file = files.find((row) => detectKind(row.original_name) === "image");
      return file ? repo.downloadMaterialFile(file.id) : null;
    },
  });
  useEffect(() => {
    if (!image.data) return;
    const objectUrl = URL.createObjectURL(image.data);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [image.data]);
  return url ? (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="block w-fit overflow-hidden rounded-2xl focus-visible:outline focus-visible:outline-2"
      aria-label={`Ampliar imagem: ${name}`}
    >
      <img src={url} alt={name} className="max-h-64 max-w-full rounded-2xl object-contain" />
    </a>
  ) : (
    <span className="flex items-center gap-2 text-xs text-muted-foreground">
      <ImageIcon className="size-5" aria-hidden />
      {image.isPending ? "Carregando imagem…" : "Imagem indisponível"}
    </span>
  );
}
