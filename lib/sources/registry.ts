import type { SourceConfig } from "./domain/source";
import { halton } from "./halton";

const SOURCES: SourceConfig[] = [halton];

export function getSource(id: string): SourceConfig | undefined {
  return SOURCES.find((s) => s.id === id);
}

export function liveSources(): SourceConfig[] {
  return SOURCES.filter((s) => s.live);
}
