#!/usr/bin/env python3
"""Follow serialized callers and modifier installations leading to one indexed site."""

import argparse
from collections import defaultdict, deque
import gzip
import json
from pathlib import Path


def rows(index, name):
    with gzip.open(index / f'{name}.jsonl.gz', 'rt', encoding='utf-8') as stream:
        for line in stream:
            yield json.loads(line)


def containing_symbols(file, scope):
    return [f"{file}#{owner['pointer']}" for owner in scope
            if owner['kind'] in ('ability', 'modifier', 'template', 'skill')]


def can_activate(edge):
    operation = edge['operation']
    if edge['kind'] == 'modifier':
        return 'Modifier' in operation and operation.startswith(('Add', 'Apply', 'Attach', 'Replace'))
    if edge['kind'] == 'template':
        return operation in ('IncludeTaskListTemplate', 'IncludeGlobalTaskListTemplate',
                             'TriggerParallelTaskListTemplate')
    return edge['kind'] == 'ability' and (
        operation in ('TriggerAbility', 'RtTriggerAbility', 'TurnInsertAbility') or
        edge['field'] in ('EntryAbility', 'PrepareAbility', 'PrepareAbilityName', 'AbilityList')
    )


def trace(index, site, depth):
    request = next((row for row in rows(index, 'sites') if row['site'] == site), None)
    if request is None:
        raise ValueError(f'Indexed site not found: {site}')
    file, _ = site.split('#', 1)
    roots = containing_symbols(file, request['scope'])
    inbound = defaultdict(list)
    task_references = []
    for edge in rows(index, 'references'):
        if edge['site'].startswith(site + '/'):
            task_references.append(edge)
        if can_activate(edge):
            for candidate in edge['candidates']:
                inbound[candidate].append(edge)

    queue = deque((symbol, 0) for symbol in reversed(roots))
    seen = set()
    chains = []
    while queue:
        symbol, hops = queue.popleft()
        if symbol in seen:
            continue
        seen.add(symbol)
        activations = inbound[symbol]
        chains.append({'symbol': symbol, 'hops': hops,
                       'inbound': activations if hops < depth else [],
                       'depthLimitReached': hops == depth and bool(activations)})
        if hops >= depth:
            continue
        for edge in activations:
            caller_file, _ = edge['site'].split('#', 1)
            caller_scope = containing_symbols(caller_file, edge['scope'])
            if caller_scope:
                queue.append((caller_scope[-1], hops + 1))

    return {'site': request, 'taskReferences': task_references,
            'containingSymbols': roots, 'candidateActivations': chains}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--index', type=Path, default=Path(__file__).resolve().parent / 'index')
    parser.add_argument('--depth', type=int, default=3, help='Number of reverse reference hops')
    parser.add_argument('site', help='Exact Config/file.json#/pointer from sites.jsonl.gz')
    args = parser.parse_args()
    if args.depth < 0:
        parser.error('--depth must be non-negative')
    try:
        result = trace(args.index, args.site, args.depth)
    except ValueError as error:
        parser.error(str(error))
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
