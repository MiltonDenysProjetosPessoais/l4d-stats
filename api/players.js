import { kv } from "@vercel/kv";

// Mock data para desenvolvimento local
const mockPlayers = [
  {
    email: "john.doe@example.com",
    name: "John Doe",
    registeredAt: "2025-01-01T10:00:00Z",
  },
  {
    email: "jane.smith@example.com",
    name: "Jane Smith",
    registeredAt: "2025-01-02T10:00:00Z",
  },
  {
    email: "alex.johnson@example.com",
    name: "Alex Johnson",
    registeredAt: "2025-01-03T10:00:00Z",
  },
  {
    email: "chris.wilson@example.com",
    name: "Chris Wilson",
    registeredAt: "2025-01-04T10:00:00Z",
  },
  {
    email: "sam.brown@example.com",
    name: "Sam Brown",
    registeredAt: "2025-01-05T10:00:00Z",
  },
];

// Modo desenvolvimento: APENAS com VERCEL_ENV=development (vercel dev)
const isDev = process.env.VERCEL_ENV === "development";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Método não permitido." });
  }
  // Em modo dev LOCAL, usar dados de exemplo para GET
  if (isDev && req.method === "GET") {
    console.log("[DEV MODE LOCAL] Retornando dados de exemplo - Jogadores");
    return res.status(200).json(mockPlayers);
  }

  // GET - list all players
  if (req.method === "GET") {
    const keys = await kv.keys("players:*");
    const players = [];

    for (const key of keys) {
      const data = await kv.get(key);
      if (data) {
        players.push(data);
      }
    }

    return res.status(200).json(players);
  }

}
