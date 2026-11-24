import { useEffect, useState } from "react"
import type { HealthResponse } from "@pronostico/shared";

const App = () => {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  useEffect(() => {
    fetch("/api/health")
      .then((response) => response.json())
      .then((json: HealthResponse) => {
        setHealth(json);
      })
      .catch((error) => {
        console.error(error)
      })
  }, [])

  let message = "Loading…";
  if (health !== null) {
    message = health.ok ? "API ok ✅" : "API not ok";
  }

  return (
    <div>
      {message}
    </div>
  )
}

export default App;