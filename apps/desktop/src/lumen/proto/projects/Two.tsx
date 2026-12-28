// Covers (ADR NEXT-sp): a shelf of light for each kind, and the projects stand on it. Each has a flower of its own,
// engraved from its road: a petal for every step. What needs the person stands largest and in its own light, what moves
// is smaller, what sleeps smaller still, and what is over stands at the end of the shelf with its back to us, as books do.

import type { CSSProperties } from "react";
import { Flower } from "./Engraved";
import { hueOf } from "./hue";
import type { Group, Item } from "./model";
import { type Board, heardOf, Name, Portfolio, useCarries } from "./parts";
import { groupWord, lifeWord, newWord, standWord, waitWord } from "./words";

export default function Two() {
  return (
    <Portfolio version="two" portrait={(item) => <Flower item={item} />}>
      {(board) => (
        <div className="lm-pp-projects-two">
          <ul className="lm-pp-projects-two__shelves">
            {board.groups.map((group, i) => (
              <Shelf key={group.name} group={group} board={board} at={i} />
            ))}
          </ul>
        </div>
      )}
    </Portfolio>
  );
}

function Shelf({ group, board, at }: { group: Group; board: Board; at: number }) {
  const [stands, over] = [group.items.filter((i) => i.life !== "over"), group.items.filter((i) => i.life === "over")];
  return (
    <li className="lm-pp-projects-two__shelf" data-group={group.name || undefined} style={{ "--lm-i": Math.min(at, 9) } as CSSProperties}>
      <h2 dir="auto">{groupWord(group.name)}</h2>
      <ul>
        {stands.map((item) => (
          <li key={item.id}>
            <Cover item={item} board={board} group={group.name} />
          </li>
        ))}
        {over.length ? (
          <li>
            <ul className="lm-pp-projects-two__spines">
              {over.map((item) => (
                <li key={item.id}>
                  <Spine item={item} board={board} group={group.name} />
                </li>
              ))}
            </ul>
          </li>
        ) : null}
      </ul>
    </li>
  );
}

function Cover({ item, board, group }: { item: Item; board: Board; group: string }) {
  const carry = useCarries();
  const how = [waitWord(item), newWord(item)].filter(Boolean).join(" · ") || lifeWord(item, board.now);
  return (
    <button
      type="button"
      className="lm-pp-projects-two__cover"
      data-project={item.id}
      data-life={item.life}
      aria-label={heardOf(item, how)}
      onClick={(e) => board.open(item.id, e.currentTarget)}
      {...hueOf(item)}
      {...carry(item, group)}
    >
      <span className="lm-pp-projects-two__stage">
        <span data-flies="portrait">
          <Flower item={item} />
        </span>
      </span>
      <span className="lm-pp-projects-two__words">
        <Name item={item} flies />
        <small>{how}</small>
        {item.life === "asleep" ? null : (
          <span className="lm-pp-projects-two__stand" dir={item.stand ? "auto" : undefined}>
            {standWord(item)}
          </span>
        )}
      </span>
    </button>
  );
}

function Spine({ item, board, group }: { item: Item; board: Board; group: string }) {
  const carry = useCarries();
  const how = lifeWord(item, board.now);
  return (
    <button type="button" className="lm-pp-projects-two__spine" data-project={item.id} title={`${item.name}. ${how}`} aria-label={heardOf(item, how)} onClick={(e) => board.open(item.id, e.currentTarget)} {...hueOf(item)} {...carry(item, group)}>
      <Name item={item} flies />
    </button>
  );
}
