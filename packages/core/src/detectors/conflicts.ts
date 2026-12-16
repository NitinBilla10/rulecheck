import type { ConflictFinding, InstructionScope, NormalizedInstruction } from '../types/index.js';

interface ScopeRelation {
  relation: 'identical' | 'overlapping' | 'disjoint';
  description: string;
}

function isGlobalScope(scope: InstructionScope): boolean {
  return scope.paths.length === 0 && scope.globs.length === 0 && !scope.area;
}

function compareScopes(a: InstructionScope, b: InstructionScope): ScopeRelation {
  if (isGlobalScope(a) && isGlobalScope(b)) {
    return { relation: 'identical', description: 'Both instructions apply repository-wide.' };
  }

  if (a.area && b.area && a.area !== b.area) {
    return {
      relation: 'disjoint',
      description: `Different target areas ("${a.area}" vs "${b.area}").`,
    };
  }

  if (a.paths.length > 0 && b.paths.length > 0) {
    const hasPathOverlap = a.paths.some((pa) =>
      b.paths.some((pb) => pa === pb || pa.startsWith(pb) || pb.startsWith(pa)),
    );
    if (!hasPathOverlap) {
      return {
        relation: 'disjoint',
        description: `Different target paths (${a.paths.join(', ')} vs ${b.paths.join(', ')}).`,
      };
    }
    const exactPaths =
      a.paths.length === b.paths.length && a.paths.every((p) => b.paths.includes(p));
    if (exactPaths && a.area === b.area) {
      return {
        relation: 'identical',
        description: 'Both instructions target the same path scope.',
      };
    }
    return { relation: 'overlapping', description: 'Target paths overlap.' };
  }

  if (a.area && b.area && a.area === b.area && a.paths.length === 0 && b.paths.length === 0) {
    return { relation: 'identical', description: `Both instructions target "${a.area}".` };
  }

  // One is global and one is scoped to a specific area/path
  return {
    relation: 'overlapping',
    description: 'One instruction is repository-wide while the other is scoped to a subset.',
  };
}

interface TopicStance {
  topic: string;
  stance: string;
  description: string;
}

function extractTopicStances(instruction: NormalizedInstruction): TopicStance[] {
  const t = instruction.normalizedText.toLowerCase();
  const stances: TopicStance[] = [];

  // 1. Language choice: TypeScript vs JavaScript
  if (
    /\buse\s+typescript\b/i.test(t) ||
    /\btypescript\s+only\b/i.test(t) ||
    /\bmust\s+(?:use|be\s+written\s+in)\s+typescript\b/i.test(t) ||
    /\bdo\s+not\s+use\s+javascript\b/i.test(t)
  ) {
    stances.push({
      topic: 'language-choice',
      stance: 'typescript',
      description: 'Requires TypeScript',
    });
  } else if (
    /\b(?:write|use)\s+(?:new\s+)?.*\bin\s+javascript\b/i.test(t) ||
    /\buse\s+javascript\b/i.test(t) ||
    /\bjavascript\s+only\b/i.test(t) ||
    /\bdo\s+not\s+use\s+typescript\b/i.test(t)
  ) {
    stances.push({
      topic: 'language-choice',
      stance: 'javascript',
      description: 'Requires/prefers JavaScript',
    });
  }

  // 2. API error handling strategy
  if (
    /\b(?:shared|centralized|global)\s+error\s+handler\b/i.test(t) &&
    instruction.polarity !== 'prohibit'
  ) {
    stances.push({
      topic: 'api-error-handling',
      stance: 'shared-handler',
      description: 'Requires shared/centralized error handler',
    });
  } else if (
    /\bhandle\s+(?:api\s+)?errors?\s+(?:individually|separately|locally|per\s+route)\b/i.test(t) ||
    /\bdo\s+not\s+use\s+(?:a\s+)?(?:shared|centralized|global)\s+error\s+handler\b/i.test(t)
  ) {
    stances.push({
      topic: 'api-error-handling',
      stance: 'individual-handlers',
      description: 'Requires individual per-route error handling',
    });
  }

  // 3. Export style: named vs default exports
  if (
    /\b(?:use|prefer)\s+named\s+exports\b/i.test(t) ||
    /\b(?:avoid|do not|don't|never)\s+use\s+default\s+exports\b/i.test(t)
  ) {
    stances.push({
      topic: 'export-style',
      stance: 'named-exports',
      description: 'Requires named exports / prohibits default exports',
    });
  } else if (
    /\b(?:use|prefer)\s+default\s+exports\b/i.test(t) ||
    /\b(?:avoid|do not|don't|never)\s+use\s+named\s+exports\b/i.test(t)
  ) {
    stances.push({
      topic: 'export-style',
      stance: 'default-exports',
      description: 'Requires default exports / prohibits named exports',
    });
  }

  // 4. Console.log allowance
  if (/\b(do not|don't|never|avoid|prohibit|no)\b.*\bconsole\.log\b/i.test(t)) {
    stances.push({
      topic: 'console-log',
      stance: 'prohibit',
      description: 'Prohibits console.log',
    });
  } else if (/\b(always|must|use)\b.*\bconsole\.log\b/i.test(t)) {
    stances.push({
      topic: 'console-log',
      stance: 'require',
      description: 'Requires/uses console.log',
    });
  }

  // 5. Generic prohibit vs require on explicit package/import target
  const prohibitMatch =
    /\b(?:do not|don't|never|prohibit|forbid|ban|must not)\s+(?:use|import|install|require)\s+([a-z0-9@/_.-]+)/i.exec(
      t,
    );
  if (prohibitMatch?.[1]) {
    const target = prohibitMatch[1].replace(/[.,;:!?]+$/, '');
    if (target.length >= 2 && !['a', 'an', 'the', 'any'].includes(target)) {
      stances.push({
        topic: `target:${target}`,
        stance: 'prohibit',
        description: `Prohibits "${target}"`,
      });
    }
  } else {
    const requireMatch = /\b(?:always|must|only)\s+(?:use|import|install)\s+([a-z0-9@/_.-]+)/i.exec(
      t,
    );
    if (requireMatch?.[1]) {
      const target = requireMatch[1].replace(/[.,;:!?]+$/, '');
      if (target.length >= 2 && !['a', 'an', 'the', 'any'].includes(target)) {
        stances.push({
          topic: `target:${target}`,
          stance: 'require',
          description: `Requires "${target}"`,
        });
      }
    }
  }

  // 6. Testing requirement vs prohibition
  if (/\b(all|every)\b.*\b(must|should)\b.*\btests?\b/i.test(t)) {
    stances.push({
      topic: 'testing-requirement',
      stance: 'require',
      description: 'Requires tests',
    });
  } else if (/\b(do not|don't|never|skip|avoid)\s+(?:writing\s+)?tests?\b/i.test(t)) {
    stances.push({
      topic: 'testing-requirement',
      stance: 'prohibit',
      description: 'Discourages/prohibits writing tests',
    });
  }

  return stances;
}

export function detectConflicts(instructions: NormalizedInstruction[]): ConflictFinding[] {
  const findings: ConflictFinding[] = [];
  const indexed = instructions.map((inst) => ({
    inst,
    stances: extractTopicStances(inst),
  }));

  const seenPairs = new Set<string>();

  for (let i = 0; i < indexed.length; i += 1) {
    const a = indexed[i]!;
    for (let j = i + 1; j < indexed.length; j += 1) {
      const b = indexed[j]!;
      if (a.inst.id === b.inst.id) {
        continue;
      }

      for (const sa of a.stances) {
        for (const sb of b.stances) {
          if (sa.topic !== sb.topic || sa.stance === sb.stance) {
            continue;
          }

          const scopeRel = compareScopes(a.inst.scope, b.inst.scope);
          if (scopeRel.relation === 'disjoint') {
            continue;
          }

          const pairKey = [a.inst.id, b.inst.id, sa.topic].sort().join(':');
          if (seenPairs.has(pairKey)) {
            continue;
          }
          seenPairs.add(pairKey);

          const isConfirmed =
            scopeRel.relation === 'identical' &&
            a.inst.polarity !== 'informational' &&
            b.inst.polarity !== 'informational';

          findings.push({
            status: isConfirmed ? 'confirmed' : 'possible',
            confidence: isConfirmed ? 0.92 : 0.72,
            topic: sa.topic,
            reason: `${sa.description} vs ${sb.description}. ${scopeRel.description}`,
            instructionA: {
              id: a.inst.id,
              text: a.inst.originalText,
              location: a.inst.location,
              scope: a.inst.scope,
            },
            instructionB: {
              id: b.inst.id,
              text: b.inst.originalText,
              location: b.inst.location,
              scope: b.inst.scope,
            },
          });
        }
      }
    }
  }

  return findings;
}
