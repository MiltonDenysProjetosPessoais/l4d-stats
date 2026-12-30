import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Login, { AdminReset } from "../../src/Login";

const response = (body, ok = true) => ({ ok, json: async () => body });

describe("acesso à conta", () => {
  it("envia as credenciais e comunica o login à aplicação", async () => {
    const user = userEvent.setup();
    const onLogin = vi.fn();
    fetch.mockResolvedValueOnce(response({ user: { id: "p1", username: "ana" } }));
    render(<Login onLogin={onLogin} />);
    await user.type(screen.getByLabelText("Nome de usuário"), "ana");
    await user.type(screen.getByLabelText("Senha"), "senha123");
    await user.click(screen.getByRole("button", { name: "Entrar" }));
    await waitFor(() => expect(onLogin).toHaveBeenCalledWith({ id: "p1", username: "ana" }));
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe("/api/auth?action=login");
    expect(JSON.parse(options.body)).toEqual({ username: "ana", password: "senha123" });
  });

  it("registra a conta e pede confirmação antes de entrar", async () => {
    const user = userEvent.setup();
    const onLogin = vi.fn();
    fetch
      .mockResolvedValueOnce(response({ registrationId: "registration-1" }))
      .mockResolvedValueOnce(response({ user: { id: "p1" }, warning: "Aviso de teste" }));
    render(<Login onLogin={onLogin} />);
    await user.click(screen.getByRole("button", { name: "Criar conta" }));
    await user.type(screen.getByLabelText("Nome de usuário"), "ana");
    await user.type(screen.getByLabelText("E-mail"), "ana@example.test");
    await user.type(screen.getByLabelText("Senha"), "senha123");
    await user.click(screen.getByRole("button", { name: "Cadastrar" }));
    expect(await screen.findByText(/Enviamos um código para ana@example.test/)).toBeTruthy();
    expect(onLogin).not.toHaveBeenCalled();
    expect(fetch.mock.calls[0][0]).toBe("/api/auth?action=register");
    await user.type(screen.getByLabelText("Código de confirmação"), "12345678");
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(onLogin).toHaveBeenCalledWith({ id: "p1" }, "Aviso de teste"));
    expect(fetch.mock.calls[1][0]).toBe("/api/auth?action=verify-email");
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ registrationId: "registration-1", code: "12345678" });
  });

  it("exibe o erro de login sem autenticar", async () => {
    const user = userEvent.setup();
    const onLogin = vi.fn();
    fetch.mockResolvedValueOnce(response({ error: "Credenciais inválidas." }, false));
    render(<Login onLogin={onLogin} />);
    await user.type(screen.getByLabelText("Nome de usuário"), "ana");
    await user.type(screen.getByLabelText("Senha"), "invalida");
    await user.click(screen.getByRole("button", { name: "Entrar" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Credenciais inválidas.");
    expect(onLogin).not.toHaveBeenCalled();
  });
});

describe("redefinição administrativa", () => {
  it("envia o ID do jogador, informa o resultado e encerra o estado ocupado", async () => {
    const user = userEvent.setup();
    const onBusyChange = vi.fn();
    const onSuccess = vi.fn();
    fetch.mockResolvedValueOnce(response({ message: "Senha atualizada." }));
    render(<AdminReset player={{ id: "p1", name: "Ana" }} busy={false} onBusyChange={onBusyChange} onSuccess={onSuccess} onCancel={vi.fn()} />);
    await user.type(screen.getByLabelText("Nova senha para Ana"), "senha123");
    await user.click(screen.getByRole("button", { name: "Redefinir senha" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith("Senha atualizada."));
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ id: "p1", password: "senha123" });
    expect(onBusyChange.mock.calls).toEqual([[true], [false]]);
  });

  it("mostra o erro retornado pela API", async () => {
    const user = userEvent.setup();
    const onSuccess = vi.fn();
    fetch.mockResolvedValueOnce(response({ error: "Não autorizado." }, false));
    render(<AdminReset player={{ id: "p1", name: "Ana" }} busy={false} onBusyChange={vi.fn()} onSuccess={onSuccess} onCancel={vi.fn()} />);
    await user.type(screen.getByLabelText("Nova senha para Ana"), "senha123");
    await user.click(screen.getByRole("button", { name: "Redefinir senha" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Não autorizado.");
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
