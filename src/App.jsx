import './App.css'
import { mibancoComments } from './data/mibancoComments'

function App() {
  return (
    <main className="page">
      <section className="hero">
        <div className="hero__content">
          <p className="hero__eyebrow">Frydryck</p>
          <h1>Welcome to Project Frydryck</h1>
          <p className="hero__description">Agent Tests</p>
        </div>
      </section>

      <section className="comments-section">
        <div className="comments-section__header">
          <h2>Menciones y comentarios públicos sobre MiBanco</h2>
          <p>
            Recopilación automática de lo que se pudo encontrar online en este
            entorno.
          </p>
        </div>

        <div className="comments-grid">
          {mibancoComments.map((item) => (
            <article key={item.url} className="comment-card">
              <p className="comment-card__text">{item.text}</p>
              <div className="comment-card__meta">
                <span>{item.source}</span>
                <a href={item.url} target="_blank" rel="noreferrer">
                  Ver fuente ↗
                </a>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  )
}

export default App
