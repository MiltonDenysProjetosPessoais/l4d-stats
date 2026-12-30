import { useState } from "react";
import { AdminReset } from "./Login";
import Avatar from "./Avatar";
import { uploadAvatar } from "./avatar-upload";

export default function AdminPanel({ players, userId, onPlayerDeleted, onPlayerRenamed, onAvatarChanged, avatarRevision }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [username, setUsername] = useState("");
  const [avatarEditingId, setAvatarEditingId] = useState(null);
  const [avatarFile, setAvatarFile] = useState(null);
  const [passwordEditingId, setPasswordEditingId] = useState(null);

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

  async function removeAvatar(player) {
    if (!window.confirm(`Remover a foto de ${player.name}?`)) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/avatar", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: player.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível remover a foto.");
      setMessage(result.message);
      onAvatarChanged();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveAvatar(event, player) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const result = await uploadAvatar(avatarFile, player.id);
      setMessage(result.message);
      setAvatarEditingId(null);
      setAvatarFile(null);
      onAvatarChanged();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-panel" aria-label="Área administrativa">
      <details className="disclosure">
        <summary>Administração de jogadores</summary>
      <div className="vote-card">
        <h2>Administração de jogadores</h2>
        <p>Excluir um jogador também remove sua conta e seus votos feitos ou recebidos.</p>
        <ul className="admin-player-list">
          {players.map((player) => (
            <li key={player.id}>
              <div className="admin-player-identity">
                <Avatar key={`${player.id}-${avatarRevision}`} id={player.id} name={player.name} revision={avatarRevision} />
                <span>{player.name}</span>
              </div>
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
                  <button type="button" className="btn-secondary" disabled={busy} aria-expanded={avatarEditingId === player.id} aria-controls={avatarEditingId === player.id ? `avatar-form-${player.id}` : undefined} onClick={() => { setAvatarEditingId(avatarEditingId === player.id ? null : player.id); setAvatarFile(null); setMessage(""); }}>
                    Definir foto
                  </button>
                  <button type="button" className="btn-secondary" disabled={busy} onClick={() => removeAvatar(player)}>
                    Remover foto
                  </button>
                  <button type="button" className="btn-secondary" disabled={busy} aria-expanded={passwordEditingId === player.id} aria-controls={passwordEditingId === player.id ? `password-form-${player.id}` : undefined} onClick={() => { setPasswordEditingId(passwordEditingId === player.id ? null : player.id); setMessage(""); }}>
                    Redefinir senha
                  </button>
                  <button type="button" className="btn-danger" disabled={busy} onClick={() => removePlayer(player)}>
                    Excluir
                  </button>
                </div>
              )}
              {avatarEditingId === player.id && (
                <form id={`avatar-form-${player.id}`} className="admin-inline-form" onSubmit={(event) => saveAvatar(event, player)}>
                  <label htmlFor={`avatar-file-${player.id}`}>Foto de {player.name}</label>
                  <input id={`avatar-file-${player.id}`} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => setAvatarFile(event.target.files[0] || null)} />
                  <small>JPG, PNG ou WebP de até 3 MB. A foto será pública.</small>
                  <div className="admin-inline-form-actions">
                    <button type="submit" className="btn-primary" disabled={busy || !avatarFile}>Salvar foto</button>
                    <button type="button" className="btn-secondary" disabled={busy} onClick={() => { setAvatarEditingId(null); setAvatarFile(null); }}>Cancelar</button>
                  </div>
                </form>
              )}
              {passwordEditingId === player.id && (
                <AdminReset
                  key={player.id}
                  player={player}
                  busy={busy}
                  onBusyChange={setBusy}
                  onSuccess={(result) => { setPasswordEditingId(null); setMessage(`${player.name}: ${result}`); }}
                  onCancel={() => setPasswordEditingId(null)}
                />
              )}
            </li>
          ))}
        </ul>
        {message && <p role="status">{message}</p>}
      </div>
      </details>
    </section>
  );
}
