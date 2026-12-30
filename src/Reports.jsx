import { useCallback, useEffect, useRef, useState } from "react";
import ReportComments from "./ReportComments";

export default function Reports({ user, authLoading }) {
  const [reports, setReports] = useState([]);
  const [search, setSearch] = useState("");
  const requestId = useRef(0);
  const [formOpen, setFormOpen] = useState(false);
  const [playerName, setPlayerName] = useState("");
  const [steamId, setSteamId] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (filter, before) => {
    const currentRequest = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ search: filter });
      if (before) params.set("before", before);
      const response = await fetch(`/api/reports?${params}`);
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível carregar os relatos.");
      if (currentRequest !== requestId.current) return;
      setReports((current) => before ? [...current, ...body.reports] : body.reports);
      setHasMore(body.hasMore);
    } catch (err) {
      if (currentRequest === requestId.current) setError(err.message);
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => load(search.trim()), 300);
    return () => {
      clearTimeout(timer);
      requestId.current += 1;
    };
  }, [load, search, user?.id]);

  async function send(method, data) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/reports", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível concluir a operação.");
      return body;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    const result = await send("POST", { playerName, steamId, description });
    if (!result) return;
    setPlayerName("");
    setSteamId("");
    setDescription("");
    setFormOpen(false);
    if (search) {
      setSearch("");
    } else {
      await load("");
    }
  }

  async function vote(report, choice) {
    const result = await send("PATCH", { id: report.id, choice });
    if (!result) return;
    setReports((current) => current.map((item) => item.id === report.id
      ? { ...item, myVote: choice, supports: item.supports + (choice === "support" ? 1 : 0), contests: item.contests + (choice === "contest" ? 1 : 0) }
      : item));
  }

  async function removeVote(report) {
    const result = await send("PATCH", { id: report.id, choice: "remove" });
    if (!result) return;
    setReports((current) => current.map((item) => item.id === report.id
      ? { ...item, myVote: null, supports: Math.max(0, item.supports - (result.removed === "support" ? 1 : 0)), contests: Math.max(0, item.contests - (result.removed === "contest" ? 1 : 0)) }
      : item));
  }

  async function remove(report) {
    if (!window.confirm("Excluir este relato, seus votos e comentários? Esta ação não pode ser desfeita.")) return;
    const result = await send("DELETE", { id: report.id });
    if (result) setReports((current) => current.filter((item) => item.id !== report.id));
  }

  return (
    <section className="vote-card reports-section" aria-labelledby="reports-title">
      <div className="reports-heading">
        <div className="reports-intro">
          <h2 id="reports-title">Relatos da comunidade</h2>
          <p>Relatos sobre trapaça, comportamento tóxico ou outras atitudes. Os relatos não são verificados e votos não comprovam as alegações.</p>
        </div>
        <div className="reports-heading-actions">
          <div className="reports-search">
            <input id="reports-search" type="search" aria-label="Buscar por nome ou Steam ID" placeholder="Nome ou Steam ID" value={search} onChange={(event) => { requestId.current += 1; setLoading(true); setSearch(event.target.value); }} maxLength={80} />
          </div>
          {user && <button type="button" className="btn-primary reports-create" aria-expanded={formOpen} aria-controls="reports-form" onClick={() => setFormOpen((open) => !open)}>{formOpen ? "Cancelar" : "+ Registrar relato"}</button>}
        </div>
      </div>
      {!user && !authLoading && <p className="reports-sign-in">Entre na sua conta para registrar, votar ou comentar em um relato.</p>}
      {formOpen && user && (
        <form id="reports-form" className="reports-form" onSubmit={submit}>
          <label>Nome do jogador<input value={playerName} onChange={(event) => setPlayerName(event.target.value)} maxLength={80} required /></label>
          <label>SteamID64 (17 dígitos)<input value={steamId} onChange={(event) => setSteamId(event.target.value)} inputMode="numeric" pattern="[0-9]{17}" maxLength={17} required /></label>
          <label>O que aconteceu?<textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} maxLength={1000} required /></label>
          <small>Não inclua informações pessoais. Um relato por Steam ID.</small>
          <button type="submit" className="btn-primary" disabled={busy || loading}>Publicar relato</button>
        </form>
      )}
      {error && <p className="auth-error" role="alert">{error}</p>}
      {loading && <p className="reports-empty">Carregando relatos...</p>}
      {!loading && !error && reports.length === 0 && <p className="reports-empty">Nenhum relato encontrado.</p>}
      <ul className="reports-list">
        {reports.map((report) => (
          <li key={report.id}>
            <div className="report-header">
              <div>
                <span className="report-player-label">Jogador relatado</span>
                <h3>{report.playerName}</h3>
                <p className="report-steam-id">Steam ID: {report.steamId}</p>
              </div>
              <strong className="report-status">Relato não verificado</strong>
            </div>
            <p className="report-description">{report.description}</p>
            <div className="report-actions">
              <button type="button" className="btn-secondary" aria-pressed={report.myVote === "support"} disabled={!user || busy || loading || report.myVote === "contest"} onClick={() => report.myVote === "support" ? removeVote(report) : vote(report, "support")}>Apoiar: {report.supports}</button>
              <button type="button" className="btn-secondary" aria-pressed={report.myVote === "contest"} disabled={!user || busy || loading || report.myVote === "support"} onClick={() => report.myVote === "contest" ? removeVote(report) : vote(report, "contest")}>Contestar: {report.contests}</button>
              {report.myVote && <small>Seu voto: {report.myVote === "support" ? "apoiou" : "contestou"}</small>}
              {user?.isAdmin && <button type="button" className="btn-danger" disabled={busy || loading} onClick={() => remove(report)}>Excluir relato</button>}
            </div>
            <ReportComments reportId={report.id} user={user} />
          </li>
        ))}
      </ul>
      {hasMore && <button type="button" className="btn-secondary" disabled={loading || busy} onClick={() => load(search.trim(), reports.at(-1).id)}>Carregar mais</button>}
    </section>
  );
}
