import { useEffect, useRef, useState } from "react";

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
  {
    id: "balanceamento",
    title: "Balanceamento de times",
    description: "Monte times equilibrados com os jogadores.",
    icon: <path d="M12 3v18M4 7h16M7 7l-4 7h8L7 7zm10 0-4 7h8l-4-7zM8 21h8" />,
  },
];

export default function Home({ user }) {
  const cardsRef = useRef(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(true);

  useEffect(() => {
    const cards = cardsRef.current;
    if (!cards) return;

    function updateControls() {
      setCanGoBack(cards.scrollLeft > 1);
      setCanGoForward(cards.scrollLeft < cards.scrollWidth - cards.clientWidth - 1);
    }

    updateControls();
    cards.addEventListener("scroll", updateControls, { passive: true });
    const observer = new ResizeObserver(updateControls);
    observer.observe(cards);
    return () => {
      cards.removeEventListener("scroll", updateControls);
      observer.disconnect();
    };
  }, []);

  function moveCards(direction) {
    const cards = cardsRef.current;
    const card = cards?.querySelector(".home-card");
    if (!card) return;
    const gap = parseFloat(window.getComputedStyle(cards).columnGap) || 0;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    cards.scrollBy({
      left: direction * (card.getBoundingClientRect().width + gap),
      behavior: reduceMotion ? "instant" : "smooth",
    });
  }

  return (
    <main className="home">
      <section className="home-hero" aria-labelledby="home-title">
        <div className="home-hero-copy">
          <div className="home-hero-kicker">Sua comunidade de Left 4 Dead</div>
          <h1 id="home-title">A amizade é forte. <span>O cover, nem tanto.</span></h1>
          <p>Acompanhe jogadores, avaliações e relatos da comunidade.</p>
        </div>
      </section>
      <section className="home-carousel" aria-label="Explorar a comunidade" aria-roledescription="carrossel">
        <div className="home-carousel-heading">
          <h2>Explore a comunidade</h2>
          <div className="home-carousel-controls">
            <button type="button" aria-label="Ver cartões anteriores" aria-controls="home-cards" onClick={() => moveCards(-1)} disabled={!canGoBack}>←</button>
            <button type="button" aria-label="Ver próximos cartões" aria-controls="home-cards" onClick={() => moveCards(1)} disabled={!canGoForward}>→</button>
          </div>
        </div>
        <nav id="home-cards" className="home-cards" ref={cardsRef} aria-label="Seções da comunidade">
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
      </section>
      {!user && (
        <div className="home-bottom">
          <p><span aria-hidden="true">ⓘ</span> Entre para votar ou registrar relatos.</p>
        </div>
      )}
    </main>
  );
}
