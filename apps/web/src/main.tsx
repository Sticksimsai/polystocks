import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import Home from "./pages/Home";
import Leaderboard from "./pages/Leaderboard";
import Terminal from "./pages/Terminal";
import Stars from "./Stars";
import { TopBar, useRoute } from "./ui";
import "./styles.css";

function App() {
  const route = useRoute();

  useEffect(() => {
    document.title = route.page === "terminal"
      ? `$${route.id.toUpperCase()} · Polystocks`
      : route.page === "leaderboard" ? "Leaderboard · Polystocks" : "Polystocks: trade the people moving the markets";
  }, [route]);

  // Deep links like #/home/how scroll to their section on first load.
  useEffect(() => {
    if (route.page === "home" && route.anchor) {
      setTimeout(() => document.getElementById(route.anchor!)?.scrollIntoView({ behavior: "smooth" }), 300);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <Stars />
      <TopBar route={route} />
      <main>
        {route.page === "home" && <Home />}
        {route.page === "terminal" && <Terminal key={route.id} id={route.id} />}
        {route.page === "leaderboard" && <Leaderboard />}
      </main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
