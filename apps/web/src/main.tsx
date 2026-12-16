import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import Home from "./pages/Home";
import Leaderboard from "./pages/Leaderboard";
import Brand from "./pages/Brand";
import { applyFont, currentFontId } from "./fonts";
import Terminal from "./pages/Terminal";
import MarketsPage from "./pages/MarketsPage";
import Docs from "./pages/Docs";

import Intro from "./Intro";
import Buybacks from "./pages/Buybacks";
import { StoryModal } from "./Story";
import { Footer, TopBar, useRoute } from "./ui";
import "./styles.css";

function App() {
  const route = useRoute();

  useEffect(() => {
    document.title = route.page === "terminal"
      ? `$${route.id.toUpperCase()} · Popstocks`
      : route.page === "leaderboard" ? "Leaderboard · Popstocks" : route.page === "brand" ? "Brand · Popstocks" : route.page === "markets" ? "Markets · Popstocks" : route.page === "buybacks" ? "Buybacks · Popstocks" : route.page === "docs" ? "Docs · Popstocks" : "Popstocks: trade the people moving the markets";
  }, [route]);

  // Cursor spotlight + gentle tilt on cards (one listener for the whole app).
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let last: HTMLElement | null = null;
    const reset = (el: HTMLElement | null) => { if (el) { el.style.removeProperty("--rx"); el.style.removeProperty("--ry"); } };
    const on = (e: PointerEvent) => {
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>(".spot, .feature, .tilt") ?? null;
      if (el !== last) { reset(last); last = el; }
      if (!el) return;
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      el.style.setProperty("--mx", `${x}px`);
      el.style.setProperty("--my", `${y}px`);
      if (el.matches(".feature, .tilt")) {
        el.style.setProperty("--rx", `${((0.5 - y / r.height) * 7).toFixed(2)}deg`);
        el.style.setProperty("--ry", `${((x / r.width - 0.5) * 9).toFixed(2)}deg`);
      }
    };
    addEventListener("pointermove", on, { passive: true });
    return () => removeEventListener("pointermove", on);
  }, []);

  // Deep links like #/home/how scroll to their section on first load.
  useEffect(() => {
    if ((route.page === "home" || route.page === "docs") && route.anchor) {
      setTimeout(() => document.getElementById(route.anchor!)?.scrollIntoView({ behavior: "smooth" }), 300);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>

      <Intro />
      <StoryModal />
      <TopBar route={route} />
      <main>
        {route.page === "home" && <Home />}
        {route.page === "terminal" && <Terminal key={route.id} id={route.id} />}
        {route.page === "leaderboard" && <Leaderboard />}
        {route.page === "markets" && <MarketsPage />}
        {route.page === "buybacks" && <Buybacks />}
        {route.page === "docs" && <Docs slug={route.slug} />}
        {route.page === "brand" && <Brand />}
      </main>
      {route.page !== "docs" && <div className="page"><Footer /></div>}
    </>
  );
}

if (currentFontId() !== "tight") applyFont(currentFontId());

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
