"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { GameSpecimen } from "@/components/games/game-specimen";
import { Button } from "@/components/ui/button";
import { type Demand, demands, games, playPath, type Skill, skills } from "@/config/games";
import { filterGames, type GameFilter } from "@/lib/filter-games";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PersonalBests } from "@/server/records";

const everything: GameFilter = { text: "", skill: null, demand: null };

export function GameLibrary({ bests }: { bests: PersonalBests | null }) {
  const [filter, setFilter] = useState(everything);
  const shown = filterGames(games, filter);

  return (
    <>
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:gap-10">
        <div className="lg:w-72">
          <label htmlFor="search" className="text-sm text-muted-foreground">
            Search
          </label>
          <div className="relative mt-2">
            <Search aria-hidden className="absolute top-3.5 left-3 size-4 text-muted-foreground" />
            <input
              id="search"
              type="search"
              value={filter.text}
              onChange={(event) => setFilter({ ...filter, text: event.target.value })}
              className="h-11 w-full rounded-control border border-muted-foreground/50 bg-surface pr-3 pl-9"
            />
          </div>
        </div>
        <Choices<Skill> label="Skill" options={skills} value={filter.skill} onChange={(skill) => setFilter({ ...filter, skill })} />
        <Choices<Demand> label="Difficulty" options={demands} value={filter.demand} onChange={(demand) => setFilter({ ...filter, demand })} />
      </div>

      <p role="status" className="mt-8 text-[0.9375rem] text-muted-foreground">
        {shown.length === games.length ? "All eight games" : `${shown.length} of ${games.length} games`}
      </p>

      {shown.length === 0 ? (
        <div className="mt-4 rounded-xl border p-8">
          <p>No game matches that. Try fewer words or another skill.</p>
          <Button variant="outline" className="mt-5" onClick={() => setFilter(everything)}>
            Show all games
          </Button>
        </div>
      ) : (
        <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((game) => {
            const best = bests?.[game.id];
            return (
              <li key={game.id} className="flex flex-col rounded-xl border bg-surface p-6">
                <GameSpecimen id={game.id} />
                <h2 className="mt-4 text-lg font-semibold">{game.name}</h2>
                <p className="mt-1.5 text-muted-foreground">{game.description}</p>
                <dl className="mt-auto grid grid-cols-3 gap-3 pt-6 text-sm">
                  <div>
                    <dt className="text-muted-foreground">Skill</dt>
                    <dd className="mt-1 font-medium">{game.skill}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Difficulty</dt>
                    <dd className="mt-1 font-medium">
                      <DemandMark demand={game.demand} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Your best</dt>
                    <dd className="mt-1 font-medium tabular-nums">{best === undefined ? "None yet" : formatNumber(best)}</dd>
                  </div>
                </dl>
                <Button asChild className="mt-5">
                  <Link href={playPath(game.id)} aria-label={`Play ${game.name}`}>
                    Play
                  </Link>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function DemandMark({ demand }: { demand: Demand }) {
  const filled = demands.indexOf(demand) + 1;
  return (
    <>
      {demand}
      <span aria-hidden className="mt-1.5 flex gap-1">
        {demands.map((name, i) => (
          <span key={name} className={cn("h-1.5 w-4 rounded-[2px]", i < filled ? "bg-signal" : "bg-tile")} />
        ))}
      </span>
    </>
  );
}

interface ChoicesProps<T extends string> {
  label: string;
  options: readonly T[];
  value: T | null;
  onChange(value: T | null): void;
}

function Choices<T extends string>({ label, options, value, onChange }: ChoicesProps<T>) {
  return (
    <div role="group" aria-label={label}>
      <p aria-hidden className="text-sm text-muted-foreground">
        {label}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === value}
            onClick={() => onChange(option === value ? null : option)}
            className="h-11 rounded-control bg-tile px-3.5 text-[0.9375rem] hover:bg-tile-hover aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}
