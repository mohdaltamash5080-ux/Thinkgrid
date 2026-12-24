"use client";

/** Only for a failure in the root layout itself, so it can rely on nothing: not even the stylesheet. */
export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeContent: "center", padding: 24, background: "#09090b", color: "#f8fafc", fontFamily: "system-ui, sans-serif" }}>
        <title>ThinkGrid stopped working</title>
        <h1 style={{ fontSize: 28 }}>ThinkGrid stopped working</h1>
        <p>Load it again. If it keeps happening, wait a minute and come back.</p>
        <button onClick={reset} style={{ justifySelf: "start", minHeight: 44, padding: "0 20px", border: 0, borderRadius: 8, background: "#8b5cf6", color: "#09090b", font: "inherit", fontWeight: 600 }}>
          Load again
        </button>
      </body>
    </html>
  );
}
