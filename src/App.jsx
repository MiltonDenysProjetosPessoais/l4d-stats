import { useState, useEffect, useMemo } from "react";
import "./App.css";
import Login from "./Login";
import AdminPanel from "./AdminPanel";
import Comments from "./Comments";
import Reports from "./Reports";
import Home from "./Home";
import Avatar from "./Avatar";
import AvatarSettings from "./AvatarSettings";

const STATS = ["mira", "cover", "comunicacao", "infectado", "nocao"];
const STAT_LABELS = {
  mira: "Mira",
  cover: "Cover",
  comunicacao: "Comunicação",
  infectado: "Infectado",
  nocao: "Noção",
};
const SECTIONS = [
  ["ranking", "Ranking"],
  ["jogadores", "Jogadores"],
  ["relatos", "Relatos"],
  ["estatisticas", "Estatísticas"],
  ["balanceamento", "Balanceamento"],
  ["comentarios", "Comentários"],
];

function currentSection() {
  const hash = window.location.hash.slice(1);
  return SECTIONS.some(([id]) => id === hash) ? hash : "inicio";
}

function balanceTeams(selectedPlayers) {
  // Ordena por overall decrescente
  const sorted = [...selectedPlayers].sort((a, b) => b.overall - a.overall);
  const teamA = [];
  const teamB = [];
  let sumA = 0;
  let sumB = 0;

  for (const p of sorted) {
    if (teamA.length < teamB.length) {
      teamA.push(p);
      sumA += p.overall;
    } else if (teamB.length < teamA.length) {
      teamB.push(p);
      sumB += p.overall;
    } else {
      // Decide pelo menor total
      if (sumA <= sumB) {
        teamA.push(p);
        sumA += p.overall;
      } else {
        teamB.push(p);
        sumB += p.overall;
      }
    }
  }

  // Reserva se ímpar
  let reserva = null;
  if (teamA.length > teamB.length) {
    reserva = teamA.pop();
    sumA -= reserva.overall;
  } else if (teamB.length > teamA.length) {
    reserva = teamB.pop();
    sumB -= reserva.overall;
  }

  return { teamA, teamB, reserva, sumA, sumB };
}

function App() {
  const [players, setPlayers] = useState([]);
  const [votes, setVotes] = useState([]);
  const [selectedName, setSelectedName] = useState(null);
  const [vote, setVote] = useState({
    mira: 3,
    cover: 3,
    comunicacao: 3,
    infectado: 3,
    nocao: 3,
  });
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [showLogin, setShowLogin] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [showAvatarSettings, setShowAvatarSettings] = useState(false);
  const [avatarRevision, setAvatarRevision] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [selectedForBalance, setSelectedForBalance] = useState([]);
  const [section, setSection] = useState(currentSection);

  async function loadPlayers() {
    const response = await fetch("/api/player");
    if (!response.ok) throw new Error("Não foi possível carregar os jogadores.");
    setPlayers(await response.json());
  }

  async function loadVotes() {
    const response = await fetch("/api/vote");
    if (!response.ok) throw new Error("Não foi possível carregar os votos.");
    setVotes(await response.json());
  }

  useEffect(() => {
    function onHashChange() {
      setSection(currentSection());
      window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    Promise.all([loadPlayers(), loadVotes()])
      .catch((error) => setLoadError(error.message))
      .finally(() => setLoading(false));
    fetch("/api/auth")
      .then((response) => {
        if (!response.ok) throw new Error("Não foi possível verificar a sessão.");
        return response.json();
      })
      .then((data) => setUser(data.user))
      .catch((error) => setLoadError(error.message))
      .finally(() => setAuthLoading(false));
  }, []);

  async function handleLogin(newUser, warning) {
    setUser(newUser);
    setShowLogin(false);
    setLoadError(warning || "");
    try {
      await loadPlayers();
    } catch (error) {
      setLoadError(error.message);
    }
  }

  async function logout() {
    try {
      const response = await fetch("/api/auth?action=logout", { method: "POST" });
      if (!response.ok) throw new Error("Não foi possível sair.");
      setUser(null);
      setShowAdmin(false);
      setShowAvatarSettings(false);
    } catch (error) {
      setLoadError(error.message);
    }
  }

  async function handlePlayerDeleted(player) {
    setPlayers((current) => current.filter((entry) => entry.id !== player.id));
    setVotes((current) => current.filter((vote) => vote.voter !== player.id && vote.player !== player.name));
    setSelectedName((current) => current === player.name ? null : current);
    setSelectedForBalance((current) => current.filter((name) => name !== player.name));
    try {
      await Promise.all([loadPlayers(), loadVotes()]);
    } catch (error) {
      setLoadError(error.message);
    }
  }

  async function handlePlayerRenamed(previous, updated) {
    setPlayers((current) => current.map((player) => player.id === updated.id ? { ...player, name: updated.name } : player));
    setSelectedName((current) => current === previous.name ? updated.name : current);
    setSelectedForBalance((current) => current.map((name) => name === previous.name ? updated.name : name));
    setVotes((current) => current.map((vote) => ({
      ...vote,
      player: vote.player === previous.name ? updated.name : vote.player,
      voter_name: vote.voter === updated.id ? updated.name : vote.voter_name,
    })));
    try {
      await Promise.all([loadPlayers(), loadVotes()]);
    } catch (error) {
      setLoadError(error.message);
    }
  }

  const otherPlayers = players;
  const selectedPlayer = otherPlayers.find((p) => p.name === selectedName);
  const playerVotes = selectedPlayer
    ? votes.filter((v) => v.player === selectedPlayer.name)
    : [];
  // Só mostra o selo se o visitante já votou naquele player
  const votedNames = new Set(
    votes.filter((v) => user && v.voter === user.id).map((v) => v.player)
  );

  function getPlayerStats(playerName, allVotes) {
    const pVotes = allVotes.filter((v) => v.player === playerName);
    if (pVotes.length === 0) {
      return { votesCount: 0, averages: {}, overall: 0 };
    }
    const averages = {};
    for (const stat of STATS) {
      const total = pVotes.reduce((sum, v) => sum + (v[stat] || 0), 0);
      averages[stat] = total / pVotes.length;
    }
    const overall =
      STATS.reduce((sum, stat) => sum + averages[stat], 0) / STATS.length;
    return { votesCount: pVotes.length, averages, overall };
  }

  const selectedPlayerStats = selectedPlayer
    ? getPlayerStats(selectedPlayer.name, votes)
    : { votesCount: 0, averages: {}, overall: 0 };
  const calculateAverage = (stat) => selectedPlayerStats.averages[stat] || 0;
  const overall = selectedPlayerStats.overall;

  const ranking = useMemo(() => {
    return players
      .map((p) => {
        const stats = getPlayerStats(p.name, votes);
        return { ...p, ...stats };
      })
      .filter((p) => p.votesCount > 0)
      .sort((a, b) => b.overall - a.overall);
  }, [players, votes]);

  // Só permite votar se ainda não votou nesse jogador
  const alreadyVoted = selectedPlayer && votes.some(
    (v) => user && v.voter === user.id && v.player === selectedPlayer.name
  );

  const addVote = async () => {
    if (!selectedPlayer || !user || user.isAdmin || alreadyVoted) return;
    const voteData = {
      player: selectedPlayer.name,
      ...vote,
    };
    try {
      const res = await fetch("/api/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(voteData),
      });
      if (!res.ok) {
        const err = await res.json();
        alert(err.error || "Erro ao votar");
        return;
      }
      await loadVotes();
      alert("Voto enviado!");
    } catch (e) {
      alert("Erro ao votar: " + e.message);
    }
  };

  // Calcula overall dos jogadores selecionados
  const selectedPlayersWithOverall = useMemo(() => {
    return players
      .map((p) => {
        const stats = getPlayerStats(p.name, votes);
        return { ...p, overall: stats.overall };
      })
      .filter((p) => selectedForBalance.includes(p.name));
  }, [players, votes, selectedForBalance]);

  const balanced = useMemo(
    () => balanceTeams(selectedPlayersWithOverall),
    [selectedPlayersWithOverall]
  );

  if (loading) {
    return (
      <div
        className="dashboard"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div style={{ textAlign: "center" }}>
          <h2>⏳ Carregando...</h2>
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard">
      {/* header */}
      <div className="header">
        <a className="site-brand" href="#" aria-label="L4D Stats, início"><span aria-hidden="true">4</span> L4D <b>Stats</b></a>
        {!authLoading && !user && (
          <button
            type="button"
            className="btn-primary header-login"
            aria-expanded={showLogin}
            aria-controls="login-panel"
            onClick={() => setShowLogin((visible) => !visible)}
          >
            Login
          </button>
        )}
        {user && (
          <div className="header-account">
            <span>Bem-vindo, <b>{user.username}</b>!</span>
            <button type="button" className="btn-secondary" aria-expanded={showAvatarSettings} aria-controls="avatar-panel" onClick={() => setShowAvatarSettings((visible) => !visible)}>
              Minha foto
            </button>
            {user.isAdmin && (
              <button type="button" className="btn-secondary" aria-expanded={showAdmin} aria-controls="admin-panel" onClick={() => setShowAdmin((visible) => !visible)}>
                Administração
              </button>
            )}
            <button type="button" className="btn-secondary" onClick={logout}>Sair</button>
          </div>
        )}
      </div>
      {loadError && <p className="auth-error" role="alert">{loadError}</p>}
      {!authLoading && !user && (
        <div id="login-panel" hidden={!showLogin}>
          <Login onLogin={handleLogin} />
        </div>
      )}
      {user && showAvatarSettings && (
        <div id="avatar-panel">
          <AvatarSettings user={user} revision={avatarRevision} onChange={() => setAvatarRevision((value) => value + 1)} />
        </div>
      )}
      {user?.isAdmin && (
        <div id="admin-panel" hidden={!showAdmin}>
          <AdminPanel players={players} userId={user.id} onPlayerDeleted={handlePlayerDeleted} onPlayerRenamed={handlePlayerRenamed} avatarRevision={avatarRevision} onAvatarChanged={() => setAvatarRevision((value) => value + 1)} />
        </div>
      )}
      {section !== "inicio" && (
        <nav className="site-nav" aria-label="Seções do site">
          <a href="#">Início</a>
          {SECTIONS.map(([id, label]) => (
            <a key={id} href={`#${id}`} aria-current={section === id ? "page" : undefined}>{label}</a>
          ))}
        </nav>
      )}

      {/* AVISO SE NÃO HÁ JOGADORES */}
      {section !== "inicio" && section !== "estatisticas" && players.length === 0 && (
        <div style={{ color: '#ffb300', textAlign: 'center', margin: '20px 0', fontWeight: 'bold', fontSize: '1.1rem' }}>
          Nenhum jogador cadastrado no sistema. Cadastre pelo menos um jogador para começar!
        </div>
      )}

      {section === "inicio" && <Home user={user} />}

      {/* Balanceamento de times */}
      {section === "balanceamento" && (
      <div className="balance-section">
        <h2>⚖️ Balanceamento de Times</h2>
        <div className="balance-select">
          <h3>Selecione jogadores para balancear:</h3>
          <div className="players-grid">
            {players.map((p) => (
              <button
                key={p.name}
                className={`player-btn ${
                  selectedForBalance.includes(p.name) ? "selected" : ""
                }`}
                onClick={() => {
                  setSelectedForBalance((prev) =>
                    prev.includes(p.name)
                      ? prev.filter((e) => e !== p.name)
                      : [...prev, p.name]
                  );
                }}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>
        {/* Tabela de resultado */}
        {selectedForBalance.length > 0 && (
          <div className="balance-table">
            <table>
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Time</th>
                  <th>Overall</th>
                </tr>
              </thead>
              <tbody>
                {balanced.teamA.map((p) => (
                  <tr key={p.name}>
                    <td>{p.name}</td>
                    <td>Time A</td>
                    <td>{p.overall.toFixed(2)}</td>
                  </tr>
                ))}
                {balanced.teamB.map((p) => (
                  <tr key={p.name}>
                    <td>{p.name}</td>
                    <td>Time B</td>
                    <td>{p.overall.toFixed(2)}</td>
                  </tr>
                ))}
                {balanced.reserva && (
                  <tr key={balanced.reserva.name}>
                    <td>{balanced.reserva.name}</td>
                    <td>Reserva</td>
                    <td>{balanced.reserva.overall.toFixed(2)}</td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>Soma total do Overall do Time A</td>
                  <td>{balanced.sumA.toFixed(2)}</td>
                </tr>
                <tr>
                  <td colSpan={2}>Soma total do Overall do Time B</td>
                  <td>{balanced.sumB.toFixed(2)}</td>
                </tr>
                <tr>
                  <td colSpan={2}>Diferença final entre os times</td>
                  <td>{Math.abs(balanced.sumA - balanced.sumB).toFixed(2)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
      )}

      {section === "estatisticas" && (
        <section className="ranking-page" aria-labelledby="statistics-title">
          <div className="ranking-page-heading">
            <div className="ranking-heading-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 20h16M6 17v-5m6 5V6m6 11V9" />
              </svg>
            </div>
            <div>
              <p className="ranking-eyebrow">COMUNIDADE</p>
              <h1 id="statistics-title">Estatísticas</h1>
              <p className="ranking-intro">Um espaço para acompanhar a comunidade.</p>
            </div>
          </div>
          <div className="ranking-empty">
            <strong>Estatísticas em breve</strong>
            <p>Estamos preparando esta área para uma atualização futura.</p>
            <a href="#">Voltar ao início <span aria-hidden="true">→</span></a>
          </div>
        </section>
      )}

      {section === "ranking" && (
      <section className="ranking-page" aria-labelledby="ranking-title">
        <div className="ranking-page-heading">
          <div className="ranking-heading-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 21h8m-4-4v4M7 4h10v5a5 5 0 0 1-10 0V4ZM7 6H4v2a4 4 0 0 0 4 4m9-6h3v2a4 4 0 0 1-4 4" />
            </svg>
          </div>
          <div>
            <p className="ranking-eyebrow">AVALIAÇÕES DA COMUNIDADE</p>
            <h1 id="ranking-title">Ranking de jogadores</h1>
            <p className="ranking-intro">Conheça os jogadores e suas avaliações da comunidade.</p>
          </div>
        </div>
        {ranking.length === 0 ? (
          <div className="ranking-empty">
            <strong>O ranking começa com a comunidade.</strong>
            <p>Ainda não há votos registrados. Explore os jogadores para fazer a primeira avaliação.</p>
            <a href="#jogadores">Ver jogadores <span aria-hidden="true">→</span></a>
          </div>
        ) : (
          <div className="ranking-cards">
            {ranking.map((p, index) => {
              return (
                <article key={p.id} className={`ranking-card ${index === 0 ? "ranking-card-leading" : ""}`}>
                  <div className="ranking-card-top">
                    <span className="ranking-place">#{index + 1}</span>
                    <span className="ranking-card-caption">{index === 0 ? "EM DESTAQUE" : "RANKING"}</span>
                  </div>
                  <div className="ranking-player">
                    <Avatar key={`${p.id}-${avatarRevision}`} id={p.id} name={p.name} revision={avatarRevision} />
                    <div className="ranking-player-info">
                      <h2>{p.name}</h2>
                      <p>{p.votesCount} {p.votesCount === 1 ? "avaliação" : "avaliações"}</p>
                    </div>
                    <div className="ranking-overall">
                      <span>OVERALL</span>
                      <strong>{p.overall.toFixed(1)}<small> / 5</small></strong>
                    </div>
                  </div>
                  <div className="ranking-attributes">
                    <div className="ranking-attributes-title">ATRIBUTOS <span>MÉDIA</span></div>
                    {STATS.map((stat) => (
                      <div className="ranking-attribute" key={stat}>
                        <div className="ranking-attribute-label">
                          <span>{STAT_LABELS[stat]}</span>
                          <strong>{p.averages[stat].toFixed(2)}</strong>
                        </div>
                        <div className="ranking-attribute-track" aria-hidden="true">
                          <div style={{ width: `${Math.min(100, Math.max(0, p.averages[stat] * 20))}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
      )}

      {/* layout principal */}
      {section === "jogadores" && (
      <>
      <div className="main-content">
        {/* coluna esquerda - seleção de jogadores + estatísticas */}
        <div className="left-panel">
          {/* seleção de jogadores */}
          <div className="vote-card">
            <h3>👥 Selecione um Jogador</h3>
            {otherPlayers.length === 0 && (
              <p style={{ color: "#888", textAlign: "center" }}>
                Nenhum outro jogador cadastrado ainda.
              </p>
            )}
            <div className="players-grid">
              {otherPlayers.map((p) => (
                <button
                  key={p.name}
                  onClick={() => setSelectedName(p.name)}
                  className={`player-btn ${
                    selectedName === p.name ? "selected" : ""
                  }`}
                >
                  {p.name}
                  {votedNames.has(p.name) && (
                    <span className="player-badge">✓ votado</span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* estatísticas do jogador */}
          {selectedPlayer && (
            <div className="vote-card">
              <h3>📊 Estatísticas de {selectedPlayer.name}</h3>
              <div className="stats-display">
                {STATS.map((stat) => {
                  const value = calculateAverage(stat);
                  const percentage = (value / 5) * 100;
                  return (
                    <div key={stat} className="stat-row">
                      <span className="stat-name">{stat}</span>
                      <div className="stat-value">
                        <div className="stat-bar">
                          <div
                            className="stat-bar-fill"
                            style={{ width: `${percentage}%` }}
                          />
                        </div>
                        <span style={{ minWidth: "35px", textAlign: "right" }}>
                          {value.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="overall-display">
                <h3>OVERALL</h3>
                <div className="overall-value">{overall.toFixed(2)}</div>
                <small style={{ color: "#999" }}>
                  baseado em{" "}
                  {playerVotes.length} voto{playerVotes.length !== 1 ? "s" : ""}
                </small>
              </div>
            </div>
          )}
        </div>

        {/* coluna direita - formulário de votação */}
        <div className="right-panel">
          {/* formulário de votação */}
          {selectedPlayer && (
            <div className="vote-card">
              <h2>🎯 Votar em: {selectedPlayer.name}</h2>
              <h3>Avalie os Atributos</h3>
              <div className="vote-inputs">
                {Object.keys(vote).map((stat) => (
                  <div key={stat} className="vote-input-group">
                    <label htmlFor={stat}>{stat}</label>
                    <input
                      id={stat}
                      type="range"
                      min="0"
                      max="5"
                      value={vote[stat]}
                      onChange={(e) =>
                        setVote({ ...vote, [stat]: Number(e.target.value) })
                      }
                      style={{ cursor: "pointer" }}
                    />
                    <span
                      style={{
                        minWidth: "30px",
                        textAlign: "right",
                        fontWeight: "bold",
                      }}
                    >
                      {vote[stat]}/5
                    </span>
                  </div>
                ))}
              </div>
              <button className="btn-primary" onClick={addVote} disabled={!user || user.isAdmin || alreadyVoted || selectedPlayer.id === user.id}>
                {!user ? "Entre para votar" : user.isAdmin ? "Administradores não podem votar" : selectedPlayer.id === user.id ? "Você não pode votar em si mesmo" : alreadyVoted ? "Você já votou" : "Enviar Voto"}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Log de quem já votou (admin ou todos) */}
      <div className="vote-log">
        <h3>Log de Votantes</h3>
        <ul style={{ listStyle: "none", padding: 0 }}>
          {votes.map((v, i) => {
            const voterName = v.voter_name || v.voterName || v.voter;
            const playerName = players.find(p => p.name === v.player)?.name || v.player;
            return (
              <li key={i} style={{ marginBottom: 4 }}>
                <span style={{ color: "#b6aaff" }}><b>{voterName}</b></span> votou em <span style={{ color: "#ffd700" }}><b>{playerName}</b></span>
              </li>
            );
          })}
        </ul>
      </div>
      </>
      )}
      {section === "relatos" && <Reports user={user} authLoading={authLoading} />}
      {section === "comentarios" && <Comments user={user} authLoading={authLoading} />}
    </div>
  );
}

export default App;

