import type { Metadata, Viewport } from "next";
import "./globals.css";
import Splash from "@/components/Splash";
import Shell from "@/components/Shell";
const base = process.env.NEXT_PUBLIC_BASE ?? "";
export const metadata: Metadata = { manifest: `${base}/manifest.webmanifest`, appleWebApp: { capable: true, title: "IDF LIVE" }, icons: { icon: `${base}/icon-192.png`, apple: `${base}/apple-touch-icon.png` }, title: "IDF LIVE 3D", description: "Tous vos transports. Une seule carte. En temps réel." };
export const viewport: Viewport = { themeColor: "#060b18", width: "device-width", initialScale: 1, viewportFit: "cover" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="fr" data-theme="dark"><body><script dangerouslySetInnerHTML={{ __html: `try{var n=navigator,q=localStorage.getItem("idf-quality")||"auto",e=q=="auto"?(n.connection&&n.connection.saveData)||(n.deviceMemory||8)<=4||(n.hardwareConcurrency||8)<=4:q=="eco";document.documentElement.dataset.q=e?"eco":"high"}catch(x){}` }} /><Splash /><Shell>{children}</Shell></body></html>;
}
