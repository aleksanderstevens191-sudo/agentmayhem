import {
  isProviderAvailable,
  type ModelSelection,
  type ProviderOptionDescriptor,
  type ServerProvider,
} from "@t3tools/contracts";

/** Ids a model's reasoning select goes by when its agent does not mark it with `role`. */
const REASONING_OPTION_IDS: ReadonlySet<string> = new Set([
  "reasoningEffort",
  "effort",
  "reasoning",
  "variant",
  "reasoning_effort",
  "thinking_level",
]);
// Keeps the prompt short: each provider's first models are its current ones.
const MODELS_PER_PROVIDER = 8;
const MESSAGE_CHARS = 4_000;

export interface AutoModelCandidate {
  readonly id: string;
  readonly label: string;
  readonly selection: Pick<ModelSelection, "instanceId" | "model">;
  readonly effort: { readonly optionId: string; readonly values: ReadonlyArray<string> } | null;
}

function reasoningSelect(descriptors: ReadonlyArray<ProviderOptionDescriptor> | undefined) {
  return descriptors?.find(
    (descriptor): descriptor is Extract<ProviderOptionDescriptor, { type: "select" }> =>
      descriptor.type === "select" &&
      (descriptor.role === "reasoning" || REASONING_OPTION_IDS.has(descriptor.id)),
  );
}

/** Models Auto may pick: on ready, signed-in providers that `usable` allows, numbered from 1. */
export function autoModelCandidates(
  providers: ReadonlyArray<ServerProvider>,
  usable: (provider: ServerProvider, model: string) => boolean,
): ReadonlyArray<AutoModelCandidate> {
  const candidates: AutoModelCandidate[] = [];
  for (const provider of providers) {
    if (
      !provider.enabled ||
      !provider.installed ||
      provider.status !== "ready" ||
      provider.auth.status === "unauthenticated" ||
      !isProviderAvailable(provider)
    ) {
      continue;
    }
    const models = provider.models
      .filter((model) => model.isLegacy !== true && usable(provider, model.slug))
      .slice(0, MODELS_PER_PROVIDER);
    for (const model of models) {
      const effort = reasoningSelect(model.capabilities?.optionDescriptors);
      candidates.push({
        id: String(candidates.length + 1),
        label: `${provider.displayName ?? provider.instanceId}: ${model.name}`,
        selection: { instanceId: provider.instanceId, model: model.slug },
        effort:
          effort === undefined
            ? null
            : { optionId: effort.id, values: effort.options.map((option) => option.id) },
      });
    }
  }
  return candidates;
}

export function buildAutoModelPrompt(
  message: string,
  candidates: ReadonlyArray<AutoModelCandidate>,
): string {
  const list = candidates
    .map(
      (candidate) =>
        `${candidate.id}. ${candidate.label}${
          candidate.effort === null ? "" : ` (effort: ${candidate.effort.values.join(", ")})`
        }`,
    )
    .join("\n");
  return `Pick the model and reasoning effort for a new chat thread, from the numbered candidates, to fit the user's first message.
- Quick questions, chit-chat, short rewrites and lookups: a fast, cheap model and its lowest effort.
- Ordinary coding, writing and analysis: a capable model and a middle effort.
- Hard debugging, large changes, multi-step plans, math and deep research: the strongest model and a high effort.
Reply with JSON only: {"model": "<candidate number>", "effort": "<one of its efforts, or empty>"}.

Candidates:
${list}

User's message:
<<<
${message.slice(0, MESSAGE_CHARS)}
>>>`;
}

/** The candidate and effort a reply names, or null when it names no candidate. */
export function resolveAutoModelReply(
  reply: { readonly model: string; readonly effort: string },
  candidates: ReadonlyArray<AutoModelCandidate>,
): ModelSelection | null {
  const candidate = candidates.find((entry) => entry.id === reply.model.trim());
  if (candidate === undefined) return null;
  const effort = reply.effort.trim();
  return candidate.effort !== null && candidate.effort.values.includes(effort)
    ? { ...candidate.selection, options: [{ id: candidate.effort.optionId, value: effort }] }
    : { ...candidate.selection };
}
