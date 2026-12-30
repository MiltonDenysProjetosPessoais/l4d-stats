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
  const [notifications, setNotifications] = useState(false);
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
        const result = await submitAuth("register", { username, password, email, notifications });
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
                <label className="notification-choice">
                  <input type="checkbox" checked={notifications} onChange={(event) => setNotifications(event.target.checked)} />
                  Quero receber avisos quando novos jogadores entrarem.
                </label>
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

export function AdminReset() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const result = await submitAuth("reset-password", { username, password });
      setMessage(result.message);
      setPassword("");
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="vote-card auth-card">
      <h2>Administração: redefinir senha</h2>
      <p>Confirme a identidade do jogador antes de alterar a senha.</p>
      <form className="auth-form" onSubmit={submit}>
        <label>Usuário<input required value={username} onChange={(event) => setUsername(event.target.value)} /></label>
        <label>Nova senha<input required type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <button className="btn-primary" disabled={busy}>{busy ? "Aguarde..." : "Redefinir senha"}</button>
        {message && <p role="status">{message}</p>}
      </form>
    </div>
  );
}
