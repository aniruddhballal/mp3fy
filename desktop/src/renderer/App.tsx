export function App() {
  const desktop = window.mp3fyDesktop;

  return (
    <main className="shell">
      <section className="welcome-card">
        <p className="eyebrow">DESKTOP EDITION</p>
        <h1>mp3fy</h1>
        <p className="message">The Windows desktop foundation is ready.</p>
        <p className="technical-note">
          Running on {desktop.platform} with Electron {desktop.version}.
        </p>
      </section>
    </main>
  );
}
