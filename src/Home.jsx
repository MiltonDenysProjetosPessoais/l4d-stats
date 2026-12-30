const sections = [
  {
    id: "ranking",
    title: "Ranking",
    description: "Veja como a comunidade se destaca.",
    icon: <path d="M3 7l4 4 5-7 5 7 4-4-2 12H5L3 7zm2 14h14" />,
  },
  {
    id: "jogadores",
    title: "Jogadores",
    description: "Explore os jogadores e suas avaliações.",
    icon: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-2a6 6 0 0 1 12 0v2H3zm13-14a3 3 0 0 1 0 6m2 2a5 5 0 0 1 3 4v2h-4" /></>,
  },
  {
    id: "relatos",
    title: "Relatos da comunidade",
    description: "Consulte relatos e avaliações da comunidade.",
    icon: <path d="M4 5h16v11H9l-5 4V5zm4 5h8m-8 3h5" />,
  },
  {
    id: "estatisticas",
    title: "Estatísticas",
    description: "Acompanhe as estatísticas da comunidade.",
    icon: <path d="M4 20h16M6 17v-5m6 5V6m6 11V9" />,
  },
];

export default function Home({ user }) {
  return (
    <main className="home">
      <section className="home-hero" aria-labelledby="home-title">
        <div className="home-hero-copy">
          <h1 id="home-title">Sua comunidade de <span>Left 4 Dead</span></h1>
          <p>Acompanhe jogadores, avaliações e relatos da comunidade.</p>
        </div>
      </section>
      <nav className="home-cards" aria-label="Explorar a comunidade">
        {sections.map((section) => (
          <article className="home-card" key={section.id}>
            <div className="home-card-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{section.icon}</svg>
            </div>
            <h2>{section.title}</h2>
            <p>{section.description}</p>
            <a className="home-card-link" href={`#${section.id}`} aria-label={`Ver ${section.title}`}>Ver <span aria-hidden="true">→</span></a>
          </article>
        ))}
      </nav>
      <div className="home-bottom">
        {!user && <p><span aria-hidden="true">ⓘ</span> Entre para votar, comentar ou registrar relatos.</p>}
        <nav className="home-extras" aria-label="Outras seções">
          <a href="#balanceamento">Balanceamento de times</a>
          <a href="#comentarios">Comentários</a>
        </nav>
      </div>
    </main>
  );
}
