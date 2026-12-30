export async function uploadAvatar(file, id) {
  if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Escolha uma imagem JPG, PNG ou WebP.");
  }
  if (file.size > 3 * 1024 * 1024) {
    throw new Error("A imagem deve ter no máximo 3 MB.");
  }
  const url = id ? `/api/avatar?id=${encodeURIComponent(id)}` : "/api/avatar";
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: file,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Não foi possível atualizar a foto.");
  return result;
}
