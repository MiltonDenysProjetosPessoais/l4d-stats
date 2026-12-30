import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Home from "../../src/Home";

describe("página inicial", () => {
  it("apresenta as seções e orienta visitantes a entrar", () => {
    render(<Home user={null} />);
    expect(screen.getByRole("heading", { name: /a amizade é forte/i })).toBeTruthy();
    expect(screen.getByText(/entre para votar ou registrar relatos/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver Ranking" }).getAttribute("href")).toBe("#ranking");
    expect(screen.getByRole("link", { name: "Ver Jogadores" }).getAttribute("href")).toBe("#jogadores");
    expect(screen.getByRole("link", { name: "Ver Relatos da comunidade" }).getAttribute("href")).toBe("#relatos");
    expect(screen.getByRole("link", { name: "Ver Estatísticas" }).getAttribute("href")).toBe("#estatisticas");
    expect(screen.getByRole("link", { name: "Ver Balanceamento de times" }).getAttribute("href")).toBe("#balanceamento");
  });

  it("não exibe o aviso de login para uma pessoa autenticada", () => {
    render(<Home user={{ id: "p1" }} />);
    expect(screen.queryByText(/entre para votar ou registrar relatos/i)).toBeNull();
  });

  it("move os cartões e desativa as setas nos limites", async () => {
    const user = userEvent.setup();
    render(<Home user={null} />);
    const cards = screen.getByRole("navigation", { name: "Seções da comunidade" });
    const previous = screen.getByRole("button", { name: "Ver cartões anteriores" });
    const next = screen.getByRole("button", { name: "Ver próximos cartões" });
    Object.defineProperties(cards, {
      scrollLeft: { value: 0, writable: true },
      clientWidth: { value: 200 },
      scrollWidth: { value: 500 },
    });
    cards.querySelector(".home-card").getBoundingClientRect = () => ({ width: 100 });
    cards.scrollBy = vi.fn(({ left }) => {
      cards.scrollLeft = Math.max(0, Math.min(300, cards.scrollLeft + left));
      fireEvent.scroll(cards);
    });
    fireEvent.scroll(cards);
    expect(previous.disabled).toBe(true);
    expect(next.disabled).toBe(false);
    await user.click(next);
    expect(cards.scrollLeft).toBe(100);
    expect(previous.disabled).toBe(false);
    await user.click(next);
    await user.click(next);
    expect(cards.scrollLeft).toBe(300);
    expect(next.disabled).toBe(true);
    await user.click(previous);
    expect(cards.scrollLeft).toBe(200);
    expect(next.disabled).toBe(false);
  });

  it("desativa animação do carrossel quando movimento reduzido está ativado", async () => {
    const user = userEvent.setup();
    window.matchMedia.mockReturnValue({ matches: true });
    render(<Home user={null} />);
    const cards = screen.getByRole("navigation", { name: "Seções da comunidade" });
    Object.defineProperties(cards, { clientWidth: { value: 100 }, scrollWidth: { value: 300 } });
    cards.querySelector(".home-card").getBoundingClientRect = () => ({ width: 100 });
    cards.scrollBy = vi.fn();
    fireEvent.scroll(cards);
    await user.click(screen.getByRole("button", { name: "Ver próximos cartões" }));
    expect(cards.scrollBy).toHaveBeenCalledWith({ left: 100, behavior: "instant" });
  });
});
