import { useState } from "react";

export default function Avatar({ id, name, revision = 0 }) {
  const [failed, setFailed] = useState(false);

  return (
    <div className="ranking-avatar" aria-hidden="true">
      {failed ? name.charAt(0).toUpperCase() : (
        <img src={`/api/avatar?id=${encodeURIComponent(id)}&v=${revision}`} alt="" onError={() => setFailed(true)} />
      )}
    </div>
  );
}
