import { useState } from "react";
import { AdminReset } from "./Login";

export default function AdminPanel({ players, userId, onPlayerDeleted }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function removePlayer(player) {
    if (!window.confirm(`Excluir ${player.name}, sua conta e todos os votos feitos ou recebidos? Esta ação não pode ser desfeita.`)) {
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/player", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: player.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível excluir o jogador.");
      setMessage(result.message);
      onPlayerDeleted(player);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-panel" aria-label="Área administrativa">
      <div className="vote-card">
        <h2>Administração de jogadores</h2>
        <p>Excluir um jogador também remove sua conta e seus votos feitos ou recebidos.</p>
        <ul className="admin-player-list">
          {players.map((player) => (
            <li key={player.id}>
              <span>{player.name}</span>
              {player.id === userId ? (
                <small>Sua conta</small>
              ) : (
                <button type="button" className="btn-danger" disabled={busy} onClick={() => removePlayer(player)}>
                  Excluir
                </button>
              )}
            </li>
          ))}
        </ul>
        {message && <p role="status">{message}</p>}
      </div>
      <AdminReset />
    </section>
  );
}
