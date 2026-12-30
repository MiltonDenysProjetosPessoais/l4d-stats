import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Reports from "../../src/Reports";

const response = (body, ok = true) => ({ ok, json: async () => body });
const report = {
  id: 8,
  playerName: "Jogador exemplo",
  steamId: "76561198000000000",
  description: "Suspeita em partida",
  supports: 1,
  contests: 0,
  myVote: null,
};

describe("relatos da comunidade", () => {
  it("apresenta o aviso de suspeita e impede votos de visitantes", async () => {
    fetch.mockResolvedValueOnce(response({ reports: [report], hasMore: false }));
    render(<Reports user={null} authLoading={false} />);
    expect(await screen.findByText("Jogador exemplo")).toBeTruthy();
    expect(screen.getByText("Jogador relatado")).toBeTruthy();
    expect(screen.getByText(/comportamento tóxico/i)).toBeTruthy();
    expect(screen.getByText("Relato não verificado")).toBeTruthy();
    expect(screen.getByText(/entre na sua conta para registrar, votar ou comentar/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Apoiar: 1" }).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: /registrar relato/i })).toBeNull();
  });

  it("publica um relato com Steam ID e atualiza a lista", async () => {
    const user = userEvent.setup();
    fetch
      .mockResolvedValueOnce(response({ reports: [], hasMore: false }))
      .mockResolvedValueOnce(response({ report }))
      .mockResolvedValueOnce(response({ reports: [report], hasMore: false }));
    render(<Reports user={{ id: "p1" }} authLoading={false} />);
    expect(await screen.findByText("Nenhum relato encontrado.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "+ Registrar relato" }));
    await user.type(screen.getByLabelText("Nome do jogador"), report.playerName);
    await user.type(screen.getByLabelText("SteamID64 (17 dígitos)"), report.steamId);
    await user.type(screen.getByLabelText("O que aconteceu?"), report.description);
    await user.click(screen.getByRole("button", { name: "Publicar relato" }));
    expect(await screen.findByText(report.playerName)).toBeTruthy();
    const [url, options] = fetch.mock.calls[1];
    expect(url).toBe("/api/reports");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual({
      playerName: report.playerName, steamId: report.steamId, description: report.description,
    });
    expect(screen.queryByLabelText("O que aconteceu?")).toBeNull();
  });

  it("registra um único voto e atualiza a contagem visível", async () => {
    const user = userEvent.setup();
    fetch
      .mockResolvedValueOnce(response({ reports: [report], hasMore: false }))
      .mockResolvedValueOnce(response({}));
    render(<Reports user={{ id: "p1" }} authLoading={false} />);
    await screen.findByText(report.playerName);
    await user.click(screen.getByRole("button", { name: "Apoiar: 1" }));
    expect(await screen.findByText("Seu voto: apoiou")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Apoiar: 2" }).disabled).toBe(false);
    expect(screen.getByRole("button", { name: "Apoiar: 2" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Contestar: 0" }).disabled).toBe(true);
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ id: 8, choice: "support" });
  });

  it.each([
    ["support", "apoiou", { supports: 1, contests: 2 }, "Apoiar: 1", "Apoiar: 0", "Contestar: 2"],
    ["contest", "contestou", { supports: 1, contests: 2 }, "Contestar: 2", "Apoiar: 1", "Contestar: 1"],
  ])("remove o próprio voto %s e permite votar novamente", async (choice, label, counts, selectedText, supportText, contestText) => {
    const user = userEvent.setup();
    fetch
      .mockResolvedValueOnce(response({ reports: [{ ...report, ...counts, myVote: choice }], hasMore: false }))
      .mockResolvedValueOnce(response({ removed: choice }));
    render(<Reports user={{ id: "p1" }} authLoading={false} />);
    expect(await screen.findByText(`Seu voto: ${label}`)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: selectedText }));
    expect(screen.queryByText(`Seu voto: ${label}`)).toBeNull();
    expect(screen.queryByRole("button", { name: "Remover meu voto" })).toBeNull();
    expect(screen.getByRole("button", { name: supportText }).disabled).toBe(false);
    expect(screen.getByRole("button", { name: contestText }).disabled).toBe(false);
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ id: 8, choice: "remove" });
  });

  it("mantém o voto e exibe o erro quando a remoção falha", async () => {
    const user = userEvent.setup();
    fetch
      .mockResolvedValueOnce(response({ reports: [{ ...report, myVote: "support" }], hasMore: false }))
      .mockResolvedValueOnce(response({ error: "Não foi possível remover o voto." }, false));
    render(<Reports user={{ id: "p1" }} authLoading={false} />);
    await user.click(await screen.findByRole("button", { name: "Apoiar: 1" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Não foi possível remover o voto.");
    expect(screen.getByText("Seu voto: apoiou")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Apoiar: 1" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("permite ler e adicionar comentários ao relato", async () => {
    const user = userEvent.setup();
    fetch
      .mockResolvedValueOnce(response({ reports: [report], hasMore: false }))
      .mockResolvedValueOnce(response({ comments: [{ id: "1", content: "Comentário anterior" }], hasMore: false }))
      .mockResolvedValueOnce(response({ id: "2", content: "Minha experiência" }));
    render(<Reports user={{ id: "p1" }} authLoading={false} />);
    await user.click(await screen.findByRole("button", { name: "Ver comentários" }));
    expect(await screen.findByText("Comentário anterior")).toBeTruthy();
    await user.type(screen.getByLabelText("Adicionar comentário"), "Minha experiência");
    await user.click(screen.getByRole("button", { name: "Publicar comentário" }));
    expect(await screen.findByText("Minha experiência")).toBeTruthy();
    expect(screen.getByLabelText("Adicionar comentário").value).toBe("");
    expect(fetch.mock.calls[1][0]).toBe("/api/reports?action=comments&id=8");
    expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ id: 8, content: "Minha experiência" });
  });

  it("permite visitantes ler comentários, mas não publicá-los", async () => {
    const user = userEvent.setup();
    fetch
      .mockResolvedValueOnce(response({ reports: [report], hasMore: false }))
      .mockResolvedValueOnce(response({ comments: [{ id: "1", content: "Comentário público" }], hasMore: false }));
    render(<Reports user={null} authLoading={false} />);
    await user.click(await screen.findByRole("button", { name: "Ver comentários" }));
    expect(await screen.findByText("Comentário público")).toBeTruthy();
    expect(screen.getByText("Entre na sua conta para comentar.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Publicar comentário" })).toBeNull();
  });

  it("exibe erros ao carregar comentários", async () => {
    const user = userEvent.setup();
    fetch
      .mockResolvedValueOnce(response({ reports: [report], hasMore: false }))
      .mockResolvedValueOnce(response({ error: "Erro ao carregar." }, false));
    render(<Reports user={{ id: "p1" }} authLoading={false} />);
    await user.click(await screen.findByRole("button", { name: "Ver comentários" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Erro ao carregar.");
  });

  it("somente remove após confirmação administrativa", async () => {
    const user = userEvent.setup();
    fetch
      .mockResolvedValueOnce(response({ reports: [report], hasMore: false }))
      .mockResolvedValueOnce(response({}));
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<Reports user={{ id: "admin", isAdmin: true }} authLoading={false} />);
    await screen.findByText(report.playerName);
    await user.click(screen.getByRole("button", { name: "Excluir relato" }));
    expect(fetch).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Excluir relato" }));
    await waitFor(() => expect(screen.queryByText(report.playerName)).toBeNull());
    expect(fetch.mock.calls[1][1].method).toBe("DELETE");
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ id: 8 });
  });

  it("filtra relatos e carrega a próxima página", async () => {
    const user = userEvent.setup();
    const second = { ...report, id: 7, playerName: "Outro jogador" };
    fetch
      .mockResolvedValueOnce(response({ reports: [], hasMore: false }))
      .mockResolvedValueOnce(response({ reports: [report], hasMore: true }))
      .mockResolvedValueOnce(response({ reports: [second], hasMore: false }));
    render(<Reports user={null} authLoading={false} />);
    await screen.findByText("Nenhum relato encontrado.");
    await user.type(screen.getByLabelText("Buscar por nome ou Steam ID"), " exemplo ");
    await screen.findByText(report.playerName);
    expect(screen.queryByRole("button", { name: "Buscar" })).toBeNull();
    expect(fetch.mock.calls[1][0]).toBe("/api/reports?search=exemplo");
    await user.click(screen.getByRole("button", { name: "Carregar mais" }));
    expect(await screen.findByText(second.playerName)).toBeTruthy();
    expect(screen.getByText(report.playerName)).toBeTruthy();
    expect(fetch.mock.calls[2][0]).toBe("/api/reports?search=exemplo&before=8");
    expect(screen.queryByRole("button", { name: "Carregar mais" })).toBeNull();
  });

  it("descarta respostas antigas e restaura a lista ao limpar a busca", async () => {
    const user = userEvent.setup();
    let resolveOld;
    fetch
      .mockResolvedValueOnce(response({ reports: [], hasMore: false }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
      .mockResolvedValueOnce(response({ reports: [report], hasMore: false }))
      .mockResolvedValueOnce(response({ reports: [], hasMore: false }));
    render(<Reports user={null} authLoading={false} />);
    await screen.findByText("Nenhum relato encontrado.");
    const input = screen.getByLabelText("Buscar por nome ou Steam ID");
    await user.type(input, "antigo");
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    await user.clear(input);
    await user.type(input, "exemplo");
    await screen.findByText(report.playerName);
    await act(async () => resolveOld(response({ reports: [{ ...report, playerName: "Resultado antigo" }], hasMore: false })));
    expect(screen.queryByText("Resultado antigo")).toBeNull();
    expect(screen.getByText(report.playerName)).toBeTruthy();
    await user.clear(input);
    await screen.findByText("Nenhum relato encontrado.");
    expect(fetch.mock.calls[3][0]).toBe("/api/reports?search=");
  });

  it("informa falhas ao carregar os relatos", async () => {
    fetch.mockResolvedValueOnce(response({ error: "Falha na consulta." }, false));
    render(<Reports user={null} authLoading={false} />);
    expect((await screen.findByRole("alert")).textContent).toBe("Falha na consulta.");
    expect(screen.queryByText("Nenhum relato encontrado.")).toBeNull();
  });
});
