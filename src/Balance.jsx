import Avatar from "./Avatar";

function Team({ name, players, total, variant, avatarRevision }) {
  return (
    <article className={`balance-team balance-team-${variant}`}>
      <div className="balance-team-heading">
        <div>
          <p>FORMAÇÃO</p>
          <h3>{name}</h3>
        </div>
        <span>{players.length} {players.length === 1 ? "jogador" : "jogadores"}</span>
      </div>
      {players.length > 0 ? (
        <ul className="balance-team-list">
          {players.map((player) => (
            <li className="balance-team-player" key={player.id}>
              <Avatar key={`${player.id}-${avatarRevision}`} id={player.id} name={player.name} revision={avatarRevision} />
              <div className="balance-team-player-name">
                <strong>{player.name}</strong>
                {player.votesCount === 0 && <small>Sem avaliações</small>}
              </div>
              <div className="balance-player-score"><span>OVERALL</span><strong>{player.overall.toFixed(2)}</strong></div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="balance-team-empty">Nenhum jogador neste time ainda.</p>
      )}
      <div className="balance-team-total"><span>Soma do overall</span><strong>{total.toFixed(2)}</strong></div>
    </article>
  );
}

export default function Balance({ players, selected, onToggle, onClear, balanced, avatarRevision }) {
  const count = selected.length;

  return (
    <section className="balance-section" aria-labelledby="balance-title">
      <div className="ranking-page-heading">
        <div className="ranking-heading-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3v17m-4 1h8M5 6h14M5 6l-3 6h6L5 6Zm14 0-3 6h6l-3-6Z" />
          </svg>
        </div>
        <div>
          <p className="ranking-eyebrow">PREPARE SUA PARTIDA</p>
          <h1 id="balance-title">Balanceamento de times</h1>
          <p className="ranking-intro">Selecione os jogadores e veja a divisão pelo overall da comunidade.</p>
        </div>
      </div>

      <div className="balance-picker">
        <div className="balance-picker-heading">
          <div>
            <h2>Quem vai jogar?</h2>
            <p>Escolha os jogadores para montar os times.</p>
          </div>
          <div className="balance-picker-actions">
            <span className="balance-count">{count} {count === 1 ? "selecionado" : "selecionados"}</span>
            {count > 0 && <button type="button" className="balance-clear" onClick={onClear}>Limpar seleção</button>}
          </div>
        </div>
        {players.length > 0 ? (
          <div className="balance-player-grid" role="group" aria-label="Selecionar jogadores">
            {players.map((player) => {
              const isSelected = selected.includes(player.name);
              return (
                <button type="button" key={player.id} className="balance-player-option" aria-pressed={isSelected} onClick={() => onToggle(player.name)}>
                  <Avatar key={`${player.id}-${avatarRevision}`} id={player.id} name={player.name} revision={avatarRevision} />
                  <span className="balance-option-name">{player.name}</span>
                  <span className="balance-option-check" aria-hidden="true">{isSelected ? "✓" : "+"}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="balance-picker-empty">Ainda não há jogadores disponíveis.</p>
        )}
      </div>

      {count > 0 ? (
        <div className="balance-results">
          <div className="balance-results-heading">
            <div>
              <p className="ranking-eyebrow">DIVISÃO AUTOMÁTICA</p>
              <h2>Times sugeridos</h2>
              <p>O resultado é atualizado conforme a seleção.</p>
            </div>
            <div className="balance-difference">
              <span>DIFERENÇA DE OVERALL</span>
              <strong>{Math.abs(balanced.sumA - balanced.sumB).toFixed(2)}</strong>
            </div>
          </div>
          <div className="balance-team-grid">
            <Team name="Time A" players={balanced.teamA} total={balanced.sumA} variant="a" avatarRevision={avatarRevision} />
            <Team name="Time B" players={balanced.teamB} total={balanced.sumB} variant="b" avatarRevision={avatarRevision} />
          </div>
          {balanced.reserva && (
            <div className="balance-reserve">
              <span className="balance-reserve-icon" aria-hidden="true">↪</span>
              <div><strong>Reserva: {balanced.reserva.name}</strong><p>Com um número ímpar de jogadores, um fica como reserva.</p></div>
              <span className="balance-reserve-score">Overall <strong>{balanced.reserva.overall.toFixed(2)}</strong></span>
            </div>
          )}
          <p className="balance-note">Jogadores sem avaliações são considerados com overall 0.00.</p>
        </div>
      ) : (
        <div className="balance-empty">
          <strong>Os times aparecem aqui</strong>
          <p>Selecione os jogadores acima para começar.</p>
        </div>
      )}
    </section>
  );
}
