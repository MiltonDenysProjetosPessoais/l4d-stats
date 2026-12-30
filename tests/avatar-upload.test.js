import { strict as assert } from "node:assert";
import test from "node:test";
import { uploadAvatar } from "../src/avatar-upload.js";

test("rejeita arquivo ausente, formato inválido ou tamanho acima do limite", async (t) => {
  const request = t.mock.method(globalThis, "fetch", async () => { throw new Error("requisição inesperada"); });
  await assert.rejects(uploadAvatar(null), /JPG, PNG ou WebP/);
  await assert.rejects(uploadAvatar({ type: "image/gif", size: 2 }), /JPG, PNG ou WebP/);
  await assert.rejects(uploadAvatar({ type: "image/png", size: 3 * 1024 * 1024 + 1 }), /3 MB/);
  assert.equal(request.mock.callCount(), 0);
});

test("envia foto válida e codifica o ID do jogador", async (t) => {
  const file = { type: "image/webp", size: 3 * 1024 * 1024 };
  const request = t.mock.method(globalThis, "fetch", async () => ({
    ok: true, json: async () => ({ message: "Foto atualizada." }),
  }));
  assert.deepEqual(await uploadAvatar(file, "id/1"), { message: "Foto atualizada." });
  const [url, options] = request.mock.calls[0].arguments;
  assert.equal(url, "/api/avatar?id=id%2F1");
  assert.equal(options.method, "POST");
  assert.equal(options.headers["Content-Type"], "application/octet-stream");
  assert.equal(options.body, file);
});

test("exibe erros informados pela API ou mensagem padrão", async (t) => {
  const file = { type: "image/jpeg", size: 1 };
  const request = t.mock.method(globalThis, "fetch", async () => ({
    ok: false, json: async () => ({ error: "Permissão negada." }),
  }));
  await assert.rejects(uploadAvatar(file), /Permissão negada/);
  assert.equal(request.mock.calls[0].arguments[0], "/api/avatar");
  request.mock.mockImplementation(async () => ({ ok: false, json: async () => ({}) }));
  await assert.rejects(uploadAvatar(file), /Não foi possível atualizar a foto/);
});
