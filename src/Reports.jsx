import { useCallback, useEffect, useState } from "react";

export default function Reports({ user, authLoading }) {
  const [reports, setReports] = useState([]);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [playerName, setPlayerName] = useState("");
  const [steamId, setSteamId] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (before) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ search: query });
      if (before) params.set("before", before);
      const response = await fetch(`/api/reports?${params}`);
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Não foi possível carregar os relatos.");
      setReports((current) => before ? [...current, ...body.reports] : body.reports);
      setHasMore(body.hasMore);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load, user?.id]);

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
    if (query) {
      setSearch("");
      setQuery("");
    } else {
      await load();
    }
  }

  async function vote(report, choice) {
    const result = await send("PATCH", { id: report.id, choice });
    if (!result) return;
    setReports((current) => current.map((item) => item.id === report.id
      ? { ...item, myVote: choice, supports: item.supports + (choice === "support" ? 1 : 0), contests: item.contests + (choice === "contest" ? 1 : 0) }
      : item));
  }

  async function remove(report) {
    if (!window.confirm("Excluir este relato e seus votos? Esta ação não pode ser desfeita.")) return;
    const result = await send("DELETE", { id: report.id });
    if (result) setReports((current) => current.filter((item) => item.id !== report.id));
  }

  return (
    <section className="vote-card reports-section" aria-labelledby="reports-title">
      <div className="reports-heading">
        <div>
          <h2 id="reports-title">Relatos da comunidade</h2>
          <p>Suspeitas não verificadas. Votos não comprovam o uso de trapaça.</p>
        </div>
        {user && <button type="button" className="btn-primary" onClick={() => setFormOpen((open) => !open)}>{formOpen ? "Cancelar" : "+ Registrar relato"}</button>}
      </div>
      <p>Quem relata ou vota não aparece publicamente; a conta fica registrada no sistema.</p>
      {!user && !authLoading && <p>Entre na sua conta para registrar ou votar em um relato.</p>}
      {formOpen && user && (
        <form className="reports-form" onSubmit={submit}>
          <label>Nome do jogador<input value={playerName} onChange={(event) => setPlayerName(event.target.value)} maxLength={80} required /></label>
          <label>SteamID64 (17 dígitos)<input value={steamId} onChange={(event) => setSteamId(event.target.value)} inputMode="numeric" pattern="[0-9]{17}" maxLength={17} required /></label>
          <label>O que aconteceu?<textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} maxLength={1000} required /></label>
          <small>Não inclua informações pessoais. Um relato por Steam ID.</small>
          <button type="submit" className="btn-primary" disabled={busy || loading}>Publicar relato</button>
        </form>
      )}
      <form className="reports-search" onSubmit={(event) => { event.preventDefault(); if (query === search.trim()) load(); else setQuery(search.trim()); }}>
        <label htmlFor="reports-search">Buscar por nome ou Steam ID</label>
        <input id="reports-search" value={search} onChange={(event) => setSearch(event.target.value)} maxLength={80} />
        <button type="submit" className="btn-secondary" disabled={loading || busy}>Buscar</button>
      </form>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {loading && <p>Carregando relatos...</p>}
      {!loading && !error && reports.length === 0 && <p>Nenhum relato encontrado.</p>}
      <ul className="reports-list">
        {reports.map((report) => (
          <li key={report.id}>
            <h3>{report.playerName}</h3>
            <p>Steam ID: {report.steamId}</p>
            <strong className="report-status">Suspeita não verificada</strong>
            <p className="report-description">{report.description}</p>
            <div className="report-actions">
              <button type="button" className="btn-secondary" disabled={!user || busy || loading || Boolean(report.myVote)} onClick={() => vote(report, "support")}>Apoiar: {report.supports}</button>
              <button type="button" className="btn-secondary" disabled={!user || busy || loading || Boolean(report.myVote)} onClick={() => vote(report, "contest")}>Contestar: {report.contests}</button>
              {report.myVote && <small>Seu voto: {report.myVote === "support" ? "apoiou" : "contestou"}</small>}
              {user?.isAdmin && <button type="button" className="btn-danger" disabled={busy || loading} onClick={() => remove(report)}>Excluir relato</button>}
            </div>
          </li>
        ))}
      </ul>
      {hasMore && <button type="button" className="btn-secondary" disabled={loading || busy} onClick={() => load(reports.at(-1).id)}>Carregar mais</button>}
    </section>
  );
}
