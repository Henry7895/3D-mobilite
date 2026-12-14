// Animation de lancement, en CSS seul : visible dès le premier affichage, sans attendre le JavaScript.
export default function Splash() {
  const lines = [["M-20 620 C90 600 120 430 200 420 S330 330 420 300", "#ffcd00"], ["M-20 250 C110 270 130 390 200 420 S300 600 420 640", "#e3051c"], ["M60 -20 C70 200 190 300 200 420 S150 700 180 860", "#00a88f"], ["M420 90 C300 140 250 330 200 420 S60 520 -20 790", "#7c3aed"]];
  return (
    <div className="splash" aria-hidden="true">
      <svg viewBox="0 0 400 840" preserveAspectRatio="xMidYMid slice">
        {lines.map(([d, c], i) => <g key={i}><path d={d} stroke={c} pathLength={1} style={{ animationDelay: `${i * 0.12}s` }} /><path className="train" d={d} pathLength={1} style={{ animationDelay: `${0.5 + i * 0.12}s` }} /></g>)}
        <circle cx="200" cy="420" r="14" />
      </svg>
      <div><b>IDF LIVE <em>3D</em></b><span>Tous vos transports. Une seule carte.</span></div>
    </div>
  );
}
