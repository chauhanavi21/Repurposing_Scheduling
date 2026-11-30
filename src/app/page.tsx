import DraftStudio from "./draft-studio";

export default function Home() {
  return (
    <>
      <header className="app-header">
        <div className="shell">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            Repostr
          </div>
        </div>
      </header>
      <main className="shell studio-main">
        <div className="studio-intro">
          <h1>
            Turn one transcript into <span>a week of posts.</span>
          </h1>
          <p>
            Paste a transcript, choose your formats, and edit drafts with the
            source beside you.
          </p>
        </div>
        <DraftStudio />
      </main>
    </>
  );
}
