import { useState } from "react";

async function submitAuth(action, data) {
  const response = await fetch(`/api/auth?action=${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Não foi possível concluir a operação.");
  return body;
}

export default function Login({ onLogin }) {
  const [registering, setRegistering] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [registrationId, setRegistrationId] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (registrationId) {
        const result = await submitAuth("verify-email", { registrationId, code });
        onLogin(result.user, result.warning);
      } else if (registering) {
        const result = await submitAuth("register", { username, password, email });
        setPassword("");
        setRegistrationId(result.registrationId);
      } else {
        const result = await submitAuth("login", { username, password });
        setPassword("");
        onLogin(result.user);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="vote-card auth-card">
      <h2>{registrationId ? "Confirmar e-mail" : registering ? "Criar conta" : "Entrar"}</h2>
      <form className="auth-form" onSubmit={submit}>
        {registrationId ? (
          <>
            <p>Enviamos um código para {email}. Ele é válido por 15 minutos.</p>
            <label>
              Código de confirmação
              <input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" value={code} onChange={(event) => setCode(event.target.value)} />
            </label>
          </>
        ) : (
          <>
            <label>
              Nome de usuário
              <input required autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} />
            </label>
            {registering && (
              <label>
                E-mail
                <input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
              </label>
            )}
            <label>
              Senha
              <input required type="password" autoComplete={registering ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            {registering && (
              <>
                <small>Usuário: 2 a 32 letras, números ou _. Senha: pelo menos 6 caracteres.</small>
                <small>Você receberá avisos por e-mail quando novos jogadores entrarem.</small>
              </>
            )}
          </>
        )}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="btn-primary" disabled={busy}>{busy ? "Aguarde..." : registrationId ? "Confirmar" : registering ? "Cadastrar" : "Entrar"}</button>
      </form>
      <button className="btn-secondary" type="button" onClick={() => { setRegistering(!registering); setRegistrationId(""); setCode(""); setError(""); setPassword(""); }}>
        {registering ? "Já tenho conta" : "Criar conta"}
      </button>
    </div>
  );
}

export function AdminReset({ player, busy, onBusyChange, onSuccess, onCancel }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    onBusyChange(true);
    setError("");
    try {
      const result = await submitAuth("reset-password", { id: player.id, password });
      onSuccess(result.message);
    } catch (err) {
      setError(err.message);
    } finally {
      onBusyChange(false);
    }
  }

  return (
    <form id={`password-form-${player.id}`} className="admin-inline-form admin-password-form" onSubmit={submit}>
      <label htmlFor={`password-${player.id}`}>Nova senha para <strong>{player.name}</strong></label>
      <small>Confirme a identidade do jogador antes de alterar a senha. As sessões dele serão encerradas.</small>
      <input id={`password-${player.id}`} required minLength={6} type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
      {error && <p className="auth-error" role="alert">{error}</p>}
      <div className="admin-inline-form-actions">
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Aguarde..." : "Redefinir senha"}</button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}
