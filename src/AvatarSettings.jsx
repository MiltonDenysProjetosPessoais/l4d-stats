import { useState } from "react";
import Avatar from "./Avatar";
import { uploadAvatar } from "./avatar-upload";

export default function AvatarSettings({ user, revision, onChange }) {
  const [file, setFile] = useState(null);
  const [inputKey, setInputKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function upload(event) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const result = await uploadAvatar(file);
      setFile(null);
      setInputKey((key) => key + 1);
      setMessage(result.message);
      onChange();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm("Remover sua foto de perfil?")) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/avatar", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível remover a foto.");
      setMessage(result.message);
      onChange();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="disclosure profile-disclosure">
      <summary>Foto de perfil</summary>
    <section className="avatar-settings vote-card" aria-labelledby="avatar-settings-title">
      <h2 id="avatar-settings-title">Foto de perfil</h2>
      <div className="avatar-settings-content">
        <Avatar key={`${user.id}-${revision}`} id={user.id} name={user.username} revision={revision} />
        <form onSubmit={upload}>
          <label htmlFor="avatar-file">Escolha sua foto</label>
          <input key={inputKey} id="avatar-file" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => setFile(event.target.files[0] || null)} />
          <small>JPG, PNG ou WebP de até 3 MB. A imagem será recortada em formato quadrado e exibida publicamente.</small>
          <div className="avatar-settings-actions">
            <button type="submit" className="btn-primary" disabled={busy || !file}>Salvar foto</button>
            <button type="button" className="btn-secondary" disabled={busy} onClick={remove}>Remover foto</button>
          </div>
        </form>
      </div>
      {message && <p role="status">{message}</p>}
    </section>
    </details>
  );
}
