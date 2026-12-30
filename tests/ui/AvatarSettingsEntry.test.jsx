import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import App from "../../src/App";

it("abre e fecha os controles de foto diretamente pelo avatar", async () => {
  const user = userEvent.setup();
  fetch.mockImplementation((url) => Promise.resolve({
    ok: true,
    json: async () => url === "/api/auth"
      ? { user: { id: "p1", username: "Jogador", isAdmin: false } }
      : [],
  }));
  render(<App />);

  const avatar = await screen.findByRole("button", { name: "Alterar foto de perfil" });
  expect(avatar.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByLabelText("Escolha sua foto")).toBeNull();
  await user.click(avatar);
  expect(avatar.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByLabelText("Escolha sua foto")).toBeTruthy();
  expect(screen.queryByText("Foto de perfil", { selector: "summary" })).toBeNull();
  await user.click(avatar);
  expect(screen.queryByLabelText("Escolha sua foto")).toBeNull();
  expect(avatar.getAttribute("aria-expanded")).toBe("false");
});
