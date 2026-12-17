/** À chaque mise à jour : changer le numéro et la liste. La fenêtre « Nouveautés » s'affiche au prochain lancement. */
export const VERSION = "8.0";
export const NEWS: { icon: string; title: string; text: string }[] = [
  { icon: "🌙", title: "Mode nuit automatique", text: "La carte passe en nuit au coucher du soleil et revient en journée au lever, selon la ville." },
  { icon: "💡", title: "Véhicules éclairés", text: "La nuit, les phares, les feux arrière et les fenêtres des bus, trams, métros et trains s’allument." },
  { icon: "✨", title: "Interface animée", text: "Ouverture de la carte en vol, panneaux élastiques, listes qui apparaissent en cascade." },
  { icon: "🗺️", title: "Carte plus nette", text: "Chargement progressif avec indicateur, meilleure définition sur les appareils modestes." },
];
