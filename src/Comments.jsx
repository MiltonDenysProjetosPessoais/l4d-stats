import { useCallback, useEffect, useState } from "react";

export default function Comments({ user, authLoading }) {
  const [comments, setComments] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const loadComments = useCallback(async (before) => {
    setLoading(true);
    setError("");
    try {
      const query = before ? `?before=${encodeURIComponent(before)}` : "";
      const response = await fetch(`/api/comments${query}`);
      if (!response.ok) throw new Error("Não foi possível carregar os comentários.");
      const result = await response.json();
      setComments((current) => before ? [...current, ...result.comments] : result.comments);
      setHasMore(result.hasMore);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadComments();
  }, [loadComments]);

  async function submit(event) {
    event.preventDefault();
    if (!content.trim() || sending || loading) return;
    setSending(true);
    setError("");
    try {
      const response = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível enviar o comentário.");
      setComments((current) => [result, ...current]);
      setContent("");
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  async function remove(comment) {
    if (!window.confirm("Excluir este comentário? Esta ação não pode ser desfeita.")) return;
    setSending(true);
    setError("");
    try {
      const response = await fetch("/api/comments", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: comment.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível excluir o comentário.");
      setComments((current) => current.filter((entry) => entry.id !== comment.id));
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="vote-card comments-section" aria-labelledby="comments-title">
      <div className="comments-heading">
        <h2 id="comments-title">Comentários</h2>
        <button type="button" className="btn-secondary" disabled={loading || sending} onClick={() => loadComments()}>
          Atualizar
        </button>
      </div>
      {user ? (
        <form className="comments-form" onSubmit={submit}>
          <label htmlFor="comment-content">Escreva um comentário</label>
          <textarea
            id="comment-content"
            value={content}
            onChange={(event) => setContent(event.target.value)}
            maxLength={1000}
            rows={3}
            required
          />
          <div className="comments-actions">
            <small>{content.length}/1000</small>
            <button type="submit" className="btn-primary" disabled={sending || loading || !content.trim()}>
              {sending ? "Enviando..." : "Comentar"}
            </button>
          </div>
        </form>
      ) : !authLoading && <p>Entre na sua conta para comentar.</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      {loading && <p>Carregando comentários...</p>}
      {!loading && !error && comments.length === 0 && <p>Ainda não há comentários.</p>}
      <ul className="comments-list">
        {comments.map((comment) => (
          <li key={comment.id}>
            <div className="comment-meta">
              <strong>{comment.author}</strong>
              <time dateTime={comment.createdAt}>{new Date(comment.createdAt).toLocaleString("pt-BR")}</time>
            </div>
            <p>{comment.content}</p>
            {user?.isAdmin && (
              <button type="button" className="btn-danger comment-delete" disabled={loading || sending} onClick={() => remove(comment)}>
                Excluir comentário
              </button>
            )}
          </li>
        ))}
      </ul>
      {hasMore && (
        <button type="button" className="btn-secondary" disabled={loading || sending} onClick={() => loadComments(comments.at(-1).id)}>
          Carregar mais
        </button>
      )}
    </section>
  );
}
