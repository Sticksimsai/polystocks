import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { fetchFeed, type FeedEvent } from "./api";
import Home from "./pages/Home";
import Leaderboard from "./pages/Leaderboard";
import Terminal from "./pages/Terminal";
import { Rail, Ticker, TopBar, useRoute } from "./ui";
import "./styles.css";

function App() {
  const route = useRoute();
  const [feed, setFeed] = useState<FeedEvent[]>([]);

  useEffect(() => {
    const load = () => fetchFeed().then((f) => setFeed(f.data));
    load();
    const t = setInterval(load, 20_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    document.title = route.page === "terminal"
      ? `$${route.id.toUpperCase()} · Polystocks`
      : route.page === "leaderboard" ? "AI leaderboard · Polystocks" : "Polystocks: trade the people moving the markets";
  }, [route]);

  return (
    <div className="shell">
      <Rail route={route} />
      <div className="main">
        <TopBar route={route} />
        <Ticker feed={feed} />
        <main>
          {route.page === "home" && <Home />}
          {route.page === "terminal" && <Terminal key={route.id} id={route.id} />}
          {route.page === "leaderboard" && <Leaderboard />}
        </main>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
