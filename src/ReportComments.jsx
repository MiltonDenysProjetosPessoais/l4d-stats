import { useState } from "react";

export default function ReportComments({ reportId, user }) {
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState([]);
  const [content, setContent] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load(before) {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ action: "comments", id: reportId });
      if (before) params.set("before", before);
      const response = await fetch(`/api/reports?${params}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível carregar os comentários.");
      setComments((current) => before ? [...current, ...result.comments] : result.comments);
      setHasMore(result.hasMore);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function toggle() {
    if (!open) load();
    setOpen((current) => !current);
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/reports?action=comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: reportId, content: content.trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível publicar o comentário.");
      setComments((current) => [result, ...current]);
      setContent("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="report-comments">
      <button type="button" className="btn-secondary" aria-expanded={open} aria-controls={`report-comments-${reportId}`} disabled={loading || busy} onClick={toggle}>
        {open ? "Ocultar comentários" : "Ver comentários"}
      </button>
      <div id={`report-comments-${reportId}`} hidden={!open}>
        {user ? (
          <form className="report-comment-form" onSubmit={submit}>
            <label htmlFor={`report-comment-${reportId}`}>Adicionar comentário</label>
            <textarea id={`report-comment-${reportId}`} value={content} onChange={(event) => setContent(event.target.value)} maxLength={1000} rows={3} required placeholder="Compartilhe sua experiência sem incluir informações pessoais" />
            <button type="submit" className="btn-secondary" disabled={busy || loading || !content.trim()}>Publicar comentário</button>
          </form>
        ) : <p className="report-comments-message">Entre na sua conta para comentar.</p>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        {loading && <p className="report-comments-message">Carregando comentários...</p>}
        {!loading && !error && comments.length === 0 && <p className="report-comments-message">Nenhum comentário ainda.</p>}
        <ul className="report-comments-list">
          {comments.map((comment) => <li key={comment.id}>{comment.content}</li>)}
        </ul>
        {hasMore && <button type="button" className="btn-secondary" disabled={loading || busy} onClick={() => load(comments.at(-1).id)}>Carregar mais comentários</button>}
      </div>
    </div>
  );
}
