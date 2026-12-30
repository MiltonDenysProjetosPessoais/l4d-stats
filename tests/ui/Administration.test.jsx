import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import AdminPanel from "../../src/AdminPanel";
import AvatarSettings from "../../src/AvatarSettings";

const response = (body, ok = true) => ({ ok, json: async () => body });
const players = [{ id: "a", name: "Admin" }, { id: "p1", name: "Ana" }];

describe("foto de perfil", () => {
  it("envia a foto escolhida e avisa a aplicação", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const file = new File(["imagem"], "foto.png", { type: "image/png" });
    fetch.mockResolvedValueOnce(response({ message: "Foto atualizada." }));
    render(<AvatarSettings user={{ id: "p1", username: "Ana" }} revision={0} onChange={onChange} />);
    expect(screen.getByRole("button", { name: "Salvar foto" }).disabled).toBe(true);
    await user.upload(screen.getByLabelText("Escolha sua foto"), file);
    await user.click(screen.getByRole("button", { name: "Salvar foto" }));
    expect((await screen.findByRole("status")).textContent).toBe("Foto atualizada.");
    expect(fetch).toHaveBeenCalledWith("/api/avatar", expect.objectContaining({ method: "POST", body: file }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Salvar foto" }).disabled).toBe(true);
  });

  it("respeita o cancelamento e apresenta falha ao remover foto", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    fetch.mockResolvedValueOnce(response({ error: "Remoção recusada." }, false));
    render(<AvatarSettings user={{ id: "p1", username: "Ana" }} revision={0} onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: "Remover foto" }));
    expect(fetch).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Remover foto" }));
    expect((await screen.findByRole("status")).textContent).toBe("Remoção recusada.");
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("administração de jogadores", () => {
  function showPanel(props = {}) {
    const callbacks = {
      onPlayerDeleted: vi.fn(),
      onPlayerRenamed: vi.fn(),
      onAvatarChanged: vi.fn(),
      ...props,
    };
    render(<AdminPanel players={players} userId="a" avatarRevision={0} {...callbacks} />);
    return callbacks;
  }

  it("não oferece ações sobre a própria conta e renomeia outro jogador", async () => {
    const user = userEvent.setup();
    fetch.mockResolvedValueOnce(response({ message: "Nome alterado.", player: { id: "p1", name: "Bia" } }));
    const callbacks = showPanel();
    await user.click(screen.getByText("Administração de jogadores", { selector: "summary" }));
    const ownRow = screen.getByText("Sua conta").closest("li");
    expect(within(ownRow).queryByRole("button", { name: "Excluir" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Editar nome" }));
    const input = screen.getByLabelText("Novo nome de usuário");
    await user.clear(input);
    await user.type(input, "Bia");
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    expect((await screen.findByRole("status")).textContent).toBe("Nome alterado.");
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ id: "p1", username: "Bia" });
    expect(callbacks.onPlayerRenamed).toHaveBeenCalledWith(players[1], { id: "p1", name: "Bia" });
  });

  it("só exclui o jogador após confirmação", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    fetch.mockResolvedValueOnce(response({ message: "Jogador excluído." }));
    const callbacks = showPanel();
    await user.click(screen.getByText("Administração de jogadores", { selector: "summary" }));
    await user.click(screen.getByRole("button", { name: "Excluir" }));
    expect(fetch).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Excluir" }));
    expect((await screen.findByRole("status")).textContent).toBe("Jogador excluído.");
    expect(fetch.mock.calls[0][1].method).toBe("DELETE");
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ id: "p1" });
    expect(callbacks.onPlayerDeleted).toHaveBeenCalledWith(players[1]);
  });

  it("envia a foto para o jogador selecionado", async () => {
    const user = userEvent.setup();
    const file = new File(["imagem"], "foto.webp", { type: "image/webp" });
    fetch.mockResolvedValueOnce(response({ message: "Foto salva." }));
    const callbacks = showPanel();
    await user.click(screen.getByText("Administração de jogadores", { selector: "summary" }));
    await user.click(screen.getByRole("button", { name: "Definir foto" }));
    await user.upload(screen.getByLabelText("Foto de Ana"), file);
    await user.click(screen.getByRole("button", { name: "Salvar foto" }));
    expect((await screen.findByRole("status")).textContent).toBe("Foto salva.");
    expect(fetch).toHaveBeenCalledWith("/api/avatar?id=p1", expect.objectContaining({ method: "POST", body: file }));
    expect(callbacks.onAvatarChanged).toHaveBeenCalledTimes(1);
  });
});
