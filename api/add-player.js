export default function handler(_req, res) {
  return res.status(410).json({ error: "Use o cadastro de conta para criar um jogador." });
}
