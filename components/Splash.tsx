// Animation de lancement, en CSS seul : visible dès le premier affichage, sans attendre le JavaScript.
export default function Splash() {
  const lines = [["M-20 620 C90 600 120 430 200 420 S330 330 420 300", "#ffcd00"], ["M-20 250 C110 270 130 390 200 420 S300 600 420 640", "#e3051c"], ["M60 -20 C70 200 190 300 200 420 S150 700 180 860", "#00a88f"], ["M420 90 C300 140 250 330 200 420 S60 520 -20 790", "#7c3aed"]];
  return (
    <div className="splash" aria-hidden="true">
      <div className="floor" />
      <svg viewBox="0 0 400 840" preserveAspectRatio="xMidYMid slice">
        {lines.map(([d, c], i) => <g key={i}><path className="glow" d={d} stroke={c} pathLength={1} style={{ animationDelay: `${i * 0.12}s` }} /><path d={d} stroke={c} pathLength={1} style={{ animationDelay: `${i * 0.12}s` }} /><path className="train" d={d} pathLength={1} style={{ animationDelay: `${0.6 + i * 0.14}s` }} /></g>)}
        {[0, 1, 2].map((i) => <circle key={i} className="wave" cx="200" cy="420" r="16" style={{ animationDelay: `${1 + i * 0.35}s` }} />)}
        <circle className="hub" cx="200" cy="420" r="15" />
      </svg>
      <div className="title">
        <b>{[..."IDF LIVE 3D"].map((c, i) => <i key={i} className={i > 8 ? "three" : ""} style={{ animationDelay: `${0.8 + i * 0.05}s` }}>{c === " " ? "\u00a0" : c}</i>)}</b>
        <span>Tous vos transports. Une seule carte.</span>
        <u />
      </div>
    </div>
  );
}
