import { useState } from "react";
import { AdminReset } from "./Login";

export default function AdminPanel({ players, userId, onPlayerDeleted, onPlayerRenamed }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [username, setUsername] = useState("");

  async function rename(event, player) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/player", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: player.id, username }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível atualizar o jogador.");
      setMessage(result.message);
      setEditingId(null);
      onPlayerRenamed(player, result.player);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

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
                <div className="admin-player-actions">
                  {editingId === player.id ? (
                    <form className="admin-rename-form" onSubmit={(event) => rename(event, player)}>
                      <label htmlFor={`rename-${player.id}`}>Novo nome de usuário</label>
                      <input id={`rename-${player.id}`} value={username} onChange={(event) => setUsername(event.target.value)} minLength={2} maxLength={32} required />
                      <button type="submit" className="btn-primary" disabled={busy}>Salvar</button>
                      <button type="button" className="btn-secondary" disabled={busy} onClick={() => setEditingId(null)}>Cancelar</button>
                    </form>
                  ) : (
                    <button type="button" className="btn-secondary" disabled={busy} onClick={() => { setEditingId(player.id); setUsername(player.name); setMessage(""); }}>
                      Editar nome
                    </button>
                  )}
                  <button type="button" className="btn-danger" disabled={busy} onClick={() => removePlayer(player)}>
                    Excluir
                  </button>
                </div>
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
