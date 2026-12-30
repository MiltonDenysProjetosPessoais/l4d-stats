import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../../src/App";

const players = [
  { id: "p1", name: "Ana" },
  { id: "p2", name: "Bia" },
  { id: "p3", name: "Caio" },
];
const vote = (player, voter, score) => ({
  player, voter, mira: score, cover: score, comunicacao: score, infectado: score, nocao: score,
});
const response = (body) => ({ ok: true, json: async () => body });

function start(section, { user = null, votes = [] } = {}) {
  window.location.hash = section;
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  fetch.mockImplementation(async (url, options) => {
    if (url === "/api/player") return response(players);
    if (url === "/api/auth") return response({ user });
    if (url === "/api/vote" && options?.method === "POST") {
      votes = [...votes, { ...JSON.parse(options.body), voter: user.id }];
      return response({});
    }
    if (url === "/api/vote") return response(votes);
    throw new Error(`Requisição não simulada: ${url}`);
  });
  render(<App />);
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("fluxos da aplicação", () => {
  it("ordena o ranking por overall e não exibe jogadores sem avaliação", async () => {
    start("ranking", { votes: [vote("Ana", "p2", 2), vote("Bia", "p1", 4)] });
    await screen.findByRole("heading", { name: "Ranking de jogadores" });
    const cards = screen.getAllByRole("article");
    expect(within(cards[0]).getByRole("heading", { name: "Bia" })).toBeTruthy();
    expect(within(cards[0]).getByText("4.0")).toBeTruthy();
    expect(within(cards[1]).getByRole("heading", { name: "Ana" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Caio" })).toBeNull();
  });

  it("atualiza as equipes e limpa a seleção", async () => {
    const user = userEvent.setup();
    start("balanceamento", { votes: [vote("Ana", "p2", 2), vote("Bia", "p1", 4)] });
    await screen.findByRole("heading", { name: "Balanceamento de times" });
    await user.click(screen.getByRole("button", { name: "Ana" }));
    await user.click(screen.getByRole("button", { name: "Bia" }));
    expect(screen.getByText("2 selecionados")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Time A" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Time B" })).toBeTruthy();
    expect(screen.getByText("2.00", { selector: ".balance-difference strong" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Limpar seleção" }));
    expect(screen.getByText("Os times aparecem aqui")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ana" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("envia voto para outro jogador e bloqueia uma segunda avaliação", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "alert").mockImplementation(() => {});
    start("jogadores", { user: { id: "p1", username: "Ana", isAdmin: false } });
    await screen.findByRole("heading", { name: /Selecione um Jogador/ });
    await user.click(screen.getByRole("button", { name: "Ana" }));
    expect(screen.getByRole("button", { name: "Você não pode votar em si mesmo" }).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "Bia" }));
    await user.click(screen.getByRole("button", { name: "Enviar Voto" }));
    expect(await screen.findByRole("button", { name: "Você já votou" })).toBeTruthy();
    const sent = fetch.mock.calls.find(([, options]) => options?.method === "POST");
    expect(JSON.parse(sent[1].body)).toEqual({
      player: "Bia", mira: 3, cover: 3, comunicacao: 3, infectado: 3, nocao: 3,
    });
    expect(window.alert).toHaveBeenCalledWith("Voto enviado!");
  });
});
