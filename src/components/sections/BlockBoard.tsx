import { useEffect, useRef, useState } from "react";
import { canPlaceBlock, hasBlockMove, type BlockGame } from "@/lib/core/block-game";

const colors = ["", "#a78bfa", "#38bdf8", "#fb923c", "#34d399", "#f472b6", "#facc15"];
export function BlockBoard({
  game,
  locked,
  onPlace,
}: {
  game: BlockGame;
  locked: boolean;
  onPlace: (slot: number, row: number, column: number) => void;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const [preview, setPreview] = useState<{ row: number; column: number } | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!locked && game.moves)
      grid.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
  }, [locked, game.moves]);
  const drag = useRef<{ slot: number; x: number; y: number; moved: boolean } | null>(null);
  const piece = selected === null ? null : game.tray[selected];
  const valid =
    !!piece && !!preview && canPlaceBlock(game.board, piece, preview.row, preview.column);
  const over = !hasBlockMove(game);
  function place(slot: number, row: number, column: number) {
    if (locked || !game.tray[slot] || !canPlaceBlock(game.board, game.tray[slot]!, row, column))
      return;
    onPlace(slot, row, column);
    setSelected(null);
    setPreview(null);
  }
  function point(x: number, y: number) {
    const rect = grid.current?.getBoundingClientRect();
    if (!rect || x < rect.left || y < rect.top || x >= rect.right || y >= rect.bottom) return null;
    return {
      row: Math.floor(((y - rect.top) / rect.height) * 8),
      column: Math.floor(((x - rect.left) / rect.width) * 8),
    };
  }
  return (
    <section className="block-game" aria-label="Jogo de blocos">
      <div className="block-game-stats">
        <div>
          <span>Pontos</span>
          <strong>{game.score}</strong>
        </div>
        <div>
          <span>Linhas</span>
          <strong>{game.lines}</strong>
        </div>
        <div>
          <span>Jogadas</span>
          <strong>{game.moves}</strong>
        </div>
      </div>
      <p className="block-game-instruction" role="status">
        {locked
          ? "Peça encaixada! Responda à pergunta para continuar."
          : over
            ? "Sem espaço para as peças restantes. Encerre a sessão ou jogue novamente."
            : "Arraste uma peça ou selecione e toque no tabuleiro. Complete linhas e colunas!"}
      </p>
      <div
        ref={grid}
        className="block-grid"
        role="group"
        aria-label="Tabuleiro 8 por 8"
        onPointerLeave={() => {
          if (!drag.current) setPreview(null);
        }}
      >
        {game.board.map((color, position) => {
          const row = Math.floor(position / 8),
            column = position % 8;
          const highlighted =
            piece &&
            preview &&
            piece.cells.some(([r, c]) => preview.row + r === row && preview.column + c === column);
          return (
            <button
              key={position}
              type="button"
              className={`block-cell ${color ? "block-cell-filled" : ""} ${highlighted ? (valid ? "block-cell-valid" : "block-cell-invalid") : ""}`}
              style={{ backgroundColor: color ? colors[color] : undefined }}
              aria-label={`Linha ${row + 1}, coluna ${column + 1}, ${color ? "ocupada" : "vazia"}`}
              disabled={locked || over}
              onPointerEnter={() => setPreview({ row, column })}
              onFocus={() => setPreview({ row, column })}
              onClick={() => selected !== null && place(selected, row, column)}
            />
          );
        })}
      </div>
      <div className="block-tray" role="group" aria-label="Peças disponíveis">
        {game.tray.map((item, slot) => (
          <button
            key={slot}
            type="button"
            className={`block-piece ${selected === slot ? "block-piece-selected" : ""}`}
            aria-label={`Selecionar peça ${slot + 1}${item ? `, ${item.cells.length} quadrados` : ", usada"}`}
            aria-pressed={selected === slot}
            disabled={!item || locked || over}
            onClick={() => setSelected(slot)}
            onPointerDown={(e) => {
              if (!item || locked) return;
              setSelected(slot);
              drag.current = { slot, x: e.clientX, y: e.clientY, moved: false };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              if (Math.hypot(e.clientX - drag.current.x, e.clientY - drag.current.y) > 8)
                drag.current.moved = true;
              if (drag.current.moved) setPreview(point(e.clientX, e.clientY));
            }}
            onPointerUp={(e) => {
              const current = drag.current;
              drag.current = null;
              if (current?.moved) {
                const target = point(e.clientX, e.clientY);
                if (target) place(current.slot, target.row, target.column);
              }
            }}
            onPointerCancel={() => {
              drag.current = null;
              setPreview(null);
            }}
          >
            {item ? (
              <span
                className="block-piece-shape"
                aria-hidden
                style={{
                  gridTemplateColumns: `repeat(${Math.max(...item.cells.map(([, c]) => c)) + 1}, 1fr)`,
                }}
              >
                {Array.from(
                  {
                    length:
                      (Math.max(...item.cells.map(([r]) => r)) + 1) *
                      (Math.max(...item.cells.map(([, c]) => c)) + 1),
                  },
                  (_, i) => {
                    const width = Math.max(...item.cells.map(([, c]) => c)) + 1;
                    return (
                      <span
                        key={i}
                        style={{
                          backgroundColor: item.cells.some(([r, c]) => r * width + c === i)
                            ? colors[item.color]
                            : "transparent",
                        }}
                      />
                    );
                  },
                )}
              </span>
            ) : (
              <span className="block-piece-used">✓</span>
            )}
            <span className="block-piece-label">{item ? `Peça ${slot + 1}` : "Encaixada"}</span>
          </button>
        ))}
      </div>
      {!!game.lastLines && (
        <p className="block-game-clear">
          {game.lastLines} {game.lastLines === 1 ? "linha eliminada" : "linhas eliminadas"}!
        </p>
      )}
      <p className="block-game-help">
        Cada peça abre um flashcard. Acertar vale +10 pontos. Se errar, veja a resposta e continue
        aprendendo.
      </p>
    </section>
  );
}
